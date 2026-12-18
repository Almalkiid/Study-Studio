import { useEffect, useRef, useState } from "preact/hooks";
import type { BookLesson } from "../core/book";
import { practicePrompt, practiceSchema, readPractice, type PracticePair } from "../core/book-practice";
import { cloudModel, requestJSON, supportsDevice } from "../core/tutor-providers";

type Props = { lesson: BookLesson; approve: (pair: PracticePair) => void };

export function BookPractice(props: Props) {
    const [open, setOpen] = useState(false);
    return <>
        <button class="plain" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Close AI practice" : "Add AI practice"}
        </button>
        {open && <PracticeEditor {...props} discard={() => setOpen(false)} />}
    </>;
}

function PracticeEditor({ lesson, approve, discard }: Props & { discard: () => void }) {
    const local = supportsDevice();
    const [cloud, setCloud] = useState(!local);
    const [selection, setSelection] = useState(lesson.passages.map(() => true));
    const [pair, setPair] = useState<PracticePair>();
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);
    const request = useRef<AbortController | null>(null);
    const field = useRef<HTMLInputElement>(null);
    const passages = lesson.passages.filter((_, i) => selection[i]);
    const prompt = practicePrompt(passages);
    useEffect(() => () => request.current?.abort(), []);

    async function generate() {
        if (!prompt || request.current) return;
        const key = field.current?.value ?? "";
        if (field.current) field.current.value = "";
        if (cloud && !key.trim()) { setError("Enter a Gemini API key for this request."); return; }
        const job = new AbortController();
        request.current = job;
        setPending(true);
        setError("");
        try {
            const value = await requestJSON(cloud ? "gemini" : "device", key, prompt, job.signal, practiceSchema);
            if (job.signal.aborted) return;
            const result = readPractice(lesson, passages, value);
            if (result) setPair(result);
            else setError("The draft had an invalid format or a quote that didn’t match. Try another selection or keep the original lesson.");
        } catch (err) {
            if (!job.signal.aborted) setError(err instanceof Error ? err.message : "Could not draft practice. Your original lesson is available.");
        } finally {
            request.current = null;
            if (!job.signal.aborted) setPending(false);
        }
    }
    return <section class="book-ai">
        <h2>{pair ? "Check the draft" : "Choose source excerpts"}</h2>
        <p class="muted">{pair
            ? "Compare the example, question and proposed answer with your source. Only the quotation was matched automatically. AI can make mistakes."
            : "Get a worked example, a teach-back goal and a practice question. Only approved cards are saved. Graded checks stay the same."}</p>
        <div class="book-source" role="region" aria-label="Source excerpts" tabIndex={0}>
            {lesson.passages.map((p, i) => pair && !selection[i] ? null : <label class="tick" key={i}>
                {!pair && <input type="checkbox" disabled={pending} checked={selection[i]} onChange={() => {
                    setSelection(selection.map((v, j) => i === j ? !v : v));
                    setError("");
                }} />}
                <span><b class="muted">{p.location} </b>{p.text}</span>
            </label>)}
        </div>
        {pair ? <>
            <div class="book-ai-card" role="status">
                <strong>{pair[0].prompt}</strong>
                <span>{pair[0].why}</span>
                <strong>{pair[1].prompt}</strong>
                <ol type="A">
                    {pair[1].choices.map((c, i) => <li key={i}>{c}{i === pair[1].answer && <b> · Proposed answer</b>}</li>)}
                </ol>
                <span>{pair[1].why}</span>
            </div>
            <button class="main" onClick={() => approve(pair)}>Approve both cards</button>
            <button class="link" onClick={discard}>Discard draft</button>
        </> : <>
            {local && <div class="choices" role="group" aria-label="Practice provider">
                <button disabled={pending} aria-pressed={!cloud} onClick={() => { setCloud(false); setError(""); }}>On device</button>
                <button disabled={pending} aria-pressed={cloud} onClick={() => { setCloud(true); setError(""); }}>Gemini API</button>
            </div>}
            <p class="muted">{cloud
                ? `Sending shares the checked excerpts with Google Gemini (${cloudModel}). Only share material you have permission to send. API fees and Google’s terms may apply.`
                : "The checked excerpts stay on this device. Your browser may need to download a model first."}</p>
            {!prompt && <p class="note" role="status">{passages.length === 0 ? "Select a passage."
                : "Deselect passages containing links, instructions, sensitive terms or lengthy text to continue."}</p>}
            {pending ? <>
                <span role="status">Drafting practice…</span>
                <button class="plain" onClick={discard}>Cancel request</button>
            </> : <>
                {cloud && <label class="stack">Gemini API key for this lesson
                    <input ref={field} class="text" type="password" autoComplete="off" spellcheck={false} />
                    <span class="muted">Use a restricted key on a trusted device. The browser can see it. The field clears on send.</span>
                </label>}
                {error && <p class="note bad" role="alert">{error}</p>}
                <button class="main" disabled={!prompt} onClick={() => void generate()}>
                    {cloud ? "Send excerpts to Gemini" : "Draft on this device"}
                </button>
            </>}
        </>}
    </section>;
}
