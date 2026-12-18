import { useEffect, useRef, useState } from "preact/hooks";
import { excerptProblem, lessonExcerpt, studyTip, type TutorInput } from "../core/tutor";
import { askTutor, cloudModel, supportsDevice, type TutorResult } from "../core/tutor-providers";
import "./tutor.css";

export function Tutor(props: TutorInput) {
    const data = lessonExcerpt(props);
    const blocked = excerptProblem(data);
    const local = supportsDevice();
    const [cloud, setCloud] = useState(!local);
    const [pending, setPending] = useState("");
    const [result, setResult] = useState<TutorResult | null>(null);
    const field = useRef<HTMLInputElement>(null);
    const request = useRef<AbortController | null>(null);
    const clearKey = () => { if (field.current) field.current.value = ""; };
    const cancel = () => {
        request.current?.abort();
        request.current = null;
        clearKey();
        setPending("");
    };
    useEffect(() => () => request.current?.abort(), []);
    const ask = async () => {
        if (blocked || request.current) return;
        const controller = new AbortController();
        request.current = controller;
        const key = field.current?.value ?? "";
        clearKey();
        setResult(null);
        setPending(cloud ? "Waiting for Gemini…" : "Checking on-device AI…");
        const answer = await askTutor(data, cloud ? { kind: "gemini", key } : { kind: "device" }, controller.signal, setPending);
        if (controller.signal.aborted) return;
        request.current = null;
        setPending("");
        setResult(answer);
    };
    return (
        <details class="card tutor" onToggle={(e) => { if (!e.currentTarget.open) cancel(); }}>
            <summary>Study tip &amp; AI tutor</summary>
            <div class="stack tutor-body">
                <div class="tutor-tip">
                    <b>Try this first</b>
                    <p>{studyTip(data)}</p>
                </div>
                {blocked ? <p class="muted">{blocked}</p> : <>
                    <h2>Get a second explanation</h2>
                    {local && <div class="choices" role="group" aria-label="Tutor provider">
                        <button disabled={!!pending} aria-pressed={!cloud} onClick={() => { clearKey(); setCloud(false); setResult(null); }}>On device</button>
                        <button disabled={!!pending} aria-pressed={cloud} onClick={() => { setCloud(true); setResult(null); }}>Gemini API</button>
                    </div>}
                    <p class="muted">{cloud
                        ? `Google Gemini (${cloudModel}) will receive the lesson data below if you send it. API fees and Google’s data terms may apply. Only share material you have permission to send.`
                        : "Your browser’s Prompt API processes this lesson on your device. First use may download a large model. No key needed."}</p>
                    <div class="tutor-preview" role="region" aria-label="Lesson data for the tutor" tabIndex={0}>
                        <b>{data.topic}</b>
                        <p>{data.question}</p>
                        <p><b>Your choice</b> · {data.selectedAnswer} · {data.confidence} · {data.isCorrect ? "Correct" : "Incorrect"}</p>
                        <p><b>Answer key</b> · {data.correctAnswer}</p>
                        <p>{data.explanation}</p>
                        <p><b>Topic totals</b> · {data.topicChecksIncludingThisOne} checked · {data.incorrect} wrong · {data.unsure} unsure</p>
                    </div>
                    {result && "feedback" in result && <section class="tutor-reply" role="status">
                        <b>{cloud ? "Gemini" : "On-device AI"} · Check against the source</b>
                        <p>{result.feedback.explanation}</p>
                        <blockquote>“{result.feedback.evidence}”<br /><span class="muted">From the answer explanation</span></blockquote>
                        <b>Try it yourself</b>
                        <p>{result.feedback.practice}</p>
                        <span class="muted">AI can make mistakes. Your grade stays the same.</span>
                    </section>}
                    {result && "error" in result && <p role="alert" class="note bad">{result.error}</p>}
                    {pending ? <>
                        <p role="status">{pending}</p>
                        <button class="plain" onClick={cancel}>Cancel</button>
                    </> : <>
                        {cloud && <label class="stack">
                            <b>Personal Gemini API key</b>
                            <input ref={field} class="text" type="password" autoComplete="off" spellcheck={false}
                                aria-label="Personal Gemini API key" placeholder="One request only" />
                            <span class="muted">The browser can see the key. Use a restricted key on a trusted device. Study Studio clears this field on send and never saves the key.</span>
                        </label>}
                        <button class="plain" onClick={() => void ask()}>{cloud ? "Send to Google Gemini" : "Explain on this device"}</button>
                    </>}
                </>}
            </div>
        </details>
    );
}
