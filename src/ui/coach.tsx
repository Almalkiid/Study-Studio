import { useEffect, useRef, useState } from "preact/hooks";
import {
    answerLimit, coachProblem, coachPrompt, coachSchema, readCoachReply, rubric,
    type CoachReply, type Reflection, type Turn,
} from "../core/coach";
import type { SignalInput } from "../core/signals";
import { lessonExcerpt, studyTip, type TutorInput } from "../core/tutor";
import { cloudModel, requestJSON, supportsDevice } from "../core/tutor-providers";
import "./coach.css";

type Rating = Extract<SignalInput, { kind: "teach" }>["rating"];
const ratings: Record<Rating, string> = { retry: "Needs work", partial: "Partly clear", clear: "Clear" };

// Optional one-utterance browser dictation. Only a deliberate click starts the microphone.
interface Recognition {
    lang: string;
    start(): void;
    abort(): void;
    onresult: (event: { results: SpeechRecognitionResultList }) => void;
    onerror: () => void;
    onend: () => void;
}
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const speech = globalThis as SpeechWindow;
const Recognizer = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;

function ReplyField({ text, setText, disabled, listening, setListening }: {
    text: string; setText: (s: string) => void; disabled: boolean; listening: boolean; setListening: (b: boolean) => void;
}) {
    const mic = useRef<Recognition | null>(null);
    const [warning, setWarning] = useState("");
    const stop = () => {
        const active = mic.current;
        mic.current = null;
        active?.abort();
        setListening(false);
    };
    useEffect(() => {
        const hide = () => { if (document.hidden) stop(); };
        document.addEventListener("visibilitychange", hide);
        return () => {
            document.removeEventListener("visibilitychange", hide);
            stop();
        };
    }, []);
    function dictate() {
        if (!Recognizer || mic.current) return;
        setWarning("");
        const failure = "Dictation is unavailable. Type your explanation instead.";
        try {
            const voice = new Recognizer();
            mic.current = voice;
            voice.lang = "en-US";
            voice.onresult = (event) => {
                if (mic.current !== voice) return;
                const spoken = event.results[0]?.[0]?.transcript?.trim();
                if (spoken) {
                    const next = [text.trim(), spoken].filter(Boolean).join(" ");
                    setText(next.slice(0, answerLimit));
                    if (next.length > answerLimit) setWarning("The last words did not fit. Check your draft.");
                }
                stop();
            };
            voice.onerror = () => { if (mic.current === voice) { setWarning(failure); stop(); } };
            voice.onend = () => { if (mic.current === voice) { mic.current = null; setListening(false); } };
            setListening(true);
            voice.start();
        } catch {
            setWarning(failure);
            stop();
        }
    }
    return <>
        <label class="stack">
            <b>Your explanation</b>
            <textarea class="text" rows={4} value={text} maxLength={answerLimit} autoComplete="off" aria-label="Your explanation"
                placeholder="The clue is… It matters because…" disabled={disabled || listening} onInput={(e) => setText(e.currentTarget.value)} />
        </label>
        <div class="coach-actions">
            <span class="muted">{text.length} / {answerLimit}</span>
            {Recognizer && <button class="link" disabled={disabled || text.length >= answerLimit}
                onClick={listening ? stop : dictate}>{listening ? "Cancel dictation" : "Start dictation"}</button>}
        </div>
        {Recognizer && <span class="muted" role="status">{listening ? "Listening for one sentence…" :
            "Your browser may send audio to its speech service. Dictate only what you can share."}</span>}
        {warning && <p class="note" role="alert">{warning}</p>}
    </>;
}

function AIReview({ data, accept, cancel }: {
    data: Reflection; accept: (reply: CoachReply) => void; cancel: () => void;
}) {
    const local = supportsDevice();
    const [cloud, setCloud] = useState(!local);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const key = useRef<HTMLInputElement>(null);
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    const blocked = coachProblem(data);
    async function send() {
        if (request.current || blocked) return;
        const controller = new AbortController();
        request.current = controller;
        const secret = key.current?.value ?? "";
        if (key.current) key.current.value = "";
        setBusy(true);
        setError("");
        try {
            const reply = await requestJSON(cloud ? "gemini" : "device", secret, coachPrompt(data), controller.signal, coachSchema);
            if (controller.signal.aborted) return;
            const checked = readCoachReply(reply, data);
            if (checked) accept(checked);
            else setError("The reply did not pass the format and quotation checks. Review it yourself or try again.");
        } catch (e) {
            if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Feedback unavailable.");
        } finally {
            if (!controller.signal.aborted) setBusy(false);
            request.current = null;
        }
    }
    return <div class="coach-ai">
        {local && <div class="choices" role="group" aria-label="Teach-back provider">
            <button disabled={busy} aria-pressed={!cloud} onClick={() => { setCloud(false); setError(""); }}>On this device</button>
            <button disabled={busy} aria-pressed={cloud} onClick={() => { setCloud(true); setError(""); }}>Google Gemini</button>
        </div>}
        <p class="muted">{cloud
            ? `Google Gemini (${cloudModel}) will receive the lesson, your answer and any previous turn shown below when you send. Fees and Google’s data terms may apply. Share only permitted material.`
            : "Your browser will process this on your device. A large model download may be required."}</p>
        <details><summary>Preview the data for this request</summary><pre tabIndex={0}>{JSON.stringify(data, null, 2)}</pre></details>
        {blocked && <p class="note">{blocked}</p>}
        {error && <p role="alert" class="note bad">{error}</p>}
        {busy ? <p role="status">Preparing feedback and a diagram…</p> : !blocked && <>
            {cloud && <label class="stack">
                <b>Teach-back Gemini key</b>
                <input type="password" class="text" ref={key} aria-label="Teach-back Gemini key" placeholder="One request only"
                    autoComplete="off" spellcheck={false} />
                <span class="muted">Use a restricted key on a trusted device. We clear the field on send.</span>
            </label>}
            <button class="main" onClick={() => void send()}>{cloud ? "Gemini feedback" : "Get feedback on this device"}</button>
        </>}
        <button class="plain" onClick={() => { request.current?.abort(); cancel(); }}>{busy ? "Cancel feedback" : "Edit draft"}</button>
    </div>;
}

function Review({ data: { lesson, answer }, ai, revise, record, rating }: {
    data: Reflection; ai: CoachReply | null; revise: (turn: Turn) => void; record: (r: Rating) => void; rating?: Rating;
}) {
    const followUp = ai?.followUp ?? studyTip(lesson);
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: "nearest" });
    }, []);
    return <section class="coach-review">
        <h2 ref={heading} tabIndex={-1}>{ai ? "AI feedback · verify each suggestion" : "Compare your explanation"}</h2>
        <blockquote>“{ai?.learnerQuote ?? answer}”<small>Your words</small></blockquote>
        <figure class="coach-diagram">
            <figcaption>{ai ? "AI reasoning diagram" : "Trace the answer"}</figcaption>
            <div><small>{ai ? "Clue in the question" : "Question"}</small>{ai?.clue ?? lesson.question}</div>
            <div><small>{ai ? "How the clue fits" : "Source explanation"}</small>{ai?.rule ?? (lesson.explanation || "Compare your reasoning with the answer below.")}</div>
            <div><small>Answer key</small><strong>{lesson.correctAnswer}</strong></div>
        </figure>
        {ai && <>
            <blockquote>“{ai.evidence}”<small>From the answer explanation</small></blockquote>
            <p class="muted">The quotes match the text. AI can still misinterpret it. Your grade stays the same.</p>
        </>}
        <dl>{rubric.map(([id, title, prompt]) => <div key={id}>
            <dt>{title}</dt><dd>{ai ? ai[id] : prompt}</dd>
        </div>)}</dl>
        <div class="coach-next"><b>One more thought</b><p>{followUp}</p></div>
        <button class="plain" onClick={() => revise({ answer, followUp })}>Revise my explanation</button>
        {!rating && <>
            <b>How clear is your explanation?</b>
            <span class="muted">Add one self-rating to your plan. Your wording and the feedback stay out of your progress.</span>
            <div class="coach-ratings">{(Object.keys(ratings) as Rating[]).map((r) =>
                <button key={r} class="plain" onClick={() => record(r)}>{ratings[r]}</button>)}</div>
        </>}
    </section>;
}

export function Coach(props: TutorInput & { onRecord: (signal: SignalInput) => void }) {
    const [open, setOpen] = useState(false);
    const [answer, setAnswer] = useState("");
    const [previous, setPrevious] = useState<Turn>();
    const [step, setStep] = useState<"draft" | "request" | "review">("draft");
    const [listening, setListening] = useState(false);
    const [ai, setAI] = useState<CoachReply | null>(null);
    const [rating, setRating] = useState<Rating>();
    const data = { lesson: lessonExcerpt(props), answer: answer.trim(), previous };
    const confirmation = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        if (rating) confirmation.current?.focus();
    }, [rating]);
    const record = (r: Rating) => {
        if (rating) return;
        props.onRecord({ kind: "teach", mode: ai ? "ai" : "self", rating: r, unit: props.question.unit, topic: props.question.topic });
        setRating(r);
    };
    const review = (reply: CoachReply | null) => { setAI(reply); setStep("review"); };
    return <details class="card coach" onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (!e.currentTarget.open && step === "request") setStep("draft");
    }}>
        <summary>Teach it back</summary>
        {open && <div class="coach-body">
            {rating && <p class="note good" role="status" ref={confirmation} tabIndex={-1}>Your self-rating · {ratings[rating]}</p>}
            {step === "review"
                ? <Review data={data} ai={ai} rating={rating} record={record}
                    revise={(turn) => { setPrevious(turn); setStep("draft"); }} />
                : <>
                    <p class="coach-next">{previous?.followUp ?? "Explain this to a beginner. What detail decides the answer, why does it matter and where else would you use it?"}</p>
                    <ReplyField text={answer} setText={setAnswer} disabled={step === "request"} listening={listening} setListening={setListening} />
                    <p class="muted">Study Studio keeps this draft only while you stay on this check.</p>
                    {step === "request"
                        ? <AIReview data={data} accept={review} cancel={() => setStep("draft")} />
                        : <>
                            <button class="main" disabled={!data.answer || listening} onClick={() => review(null)}>Review it myself</button>
                            <button class="plain" disabled={!data.answer || listening} onClick={() => setStep("request")}>Ask AI for feedback</button>
                        </>}
                </>}
        </div>}
    </details>;
}
