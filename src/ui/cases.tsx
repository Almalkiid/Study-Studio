import { useEffect, useRef, useState } from "preact/hooks";
import { approvalTiming, auditCases, caseEvidence, diagnosisPrompt, diagnosisSchema, followUp, outcome, readDiagnosis, reasons, samplingModel, scenarioFor,
    type CaseRecord, type Diagnosis, type GradedCheck } from "../core/cases";
import type { Probe, Scenario } from "../core/case-library";
import type { Pack, TopicPack } from "../core/pack";
import type { Study } from "../core/rounds";
import type { SignalInput } from "../core/signals";
import { requestJSON, supportsDevice } from "../core/tutor-providers";
import type { Bank, Question } from "../core/types";
import type { Subject } from "../subjects/course";
import "./cases.css";

type Recorder = { onRecord: (s: SignalInput) => void };
type Topic = Pick<TopicPack, "topic" | "unit">;
type Reason = CaseRecord["reason"];

function AuditModel({ id }: { id: string }) {
    const sample = id === "audit-sample";
    const [value, change] = useState(sample ? 9 : 30);
    const rates = sample ? samplingModel(value) : null;
    return <section class="case-model">
        <b>{sample ? "Change the excluded group" : "Move the second approval"}</b>
        <p>{sample
            ? "Imagine two equal groups of payments. Exactly 1% of preferred payments are late. Vary the other group’s rate."
            : "Approval A was at 09:15 and release was at 09:20. The log records only whole minutes."}</p>
        <label class="case-stack">
            <span>{sample ? "Other payments late · " + value + "%" : "Approval B · 09:" + value}</span>
            <input aria-label={sample ? "Other payments late" : "Approval B minute"} type="range"
                min={sample ? 0 : 16} max={sample ? 20 : 30} value={value}
                onInput={(e) => change(e.currentTarget.valueAsNumber)} />
        </label>
        <output>{rates
            ? `Expected rate using only preferred payments · ${rates.preferredOnly}% with 30 or 3,000 draws. All payments · ${rates.allPayments}%.`
            : approvalTiming(value)}</output>
    </section>;
}

function Diagnostic({ data }: { data: ReturnType<typeof caseEvidence> }) {
    const [device, setDevice] = useState(supportsDevice);
    const [pending, setPending] = useState(false);
    const [failure, setFailure] = useState("");
    const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
    const [path, setPath] = useState<"yes" | "no" | "unsure" | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const request = useRef<AbortController | null>(null);
    const prompt = diagnosisPrompt(data);
    useEffect(() => () => request.current?.abort(), []);
    if (!prompt) return <p class="muted">This material can’t be verified for AI feedback. You can still reflect below.</p>;
    const clear = () => { if (input.current) input.current.value = ""; };
    const cancel = () => {
        request.current?.abort();
        request.current = null;
        clear();
        setPending(false);
    };
    const ask = async () => {
        if (request.current) return;
        const key = input.current?.value ?? "";
        clear();
        const controller = new AbortController();
        request.current = controller;
        setPending(true);
        setFailure("");
        try {
            const result = await requestJSON(device ? "device" : "gemini", key, prompt, controller.signal, diagnosisSchema);
            if (controller.signal.aborted) return;
            const checked = readDiagnosis(result, data);
            if (checked) setDiagnosis(checked);
            else setFailure("The reply could not be checked against these explanations. Try again or reflect below.");
        } catch (error) {
            if (!controller.signal.aborted) setFailure(error instanceof Error ? error.message : "The AI could not run.");
        } finally {
            if (!controller.signal.aborted) cancel();
        }
    };
    return <details class="case-ai" onToggle={(e) => { if (!e.currentTarget.open) cancel(); }}>
        <summary>Investigate with AI</summary>
        {diagnosis ? <div class="case-stack">
            <p class="muted">{device ? "On device" : "Google Gemini"} · A possibility to check. AI can make mistakes.</p>
            <p>{diagnosis.hypothesis}</p>
            <p class="note">From your material · “{diagnosis.evidence}”</p>
            <b>{diagnosis.probe}</b>
            <div class="choices">{(["yes", "no", "unsure"] as const).map((choice) =>
                <button key={choice} aria-pressed={path === choice} onClick={() => setPath(choice)}>
                    {{ yes: "Yes", no: "No", unsure: "Unsure" }[choice]}
                </button>)}</div>
            {path && <p role="status">{path === "unsure" ? reasons.unsure.action : diagnosis[path]}</p>}
        </div> : <div class="case-stack">
            {supportsDevice() && <div class="choices">
                <button disabled={pending} aria-pressed={device} onClick={() => { clear(); setDevice(true); setFailure(""); }}>On device</button>
                <button disabled={pending} aria-pressed={!device} onClick={() => { setDevice(false); setFailure(""); }}>Gemini API</button>
            </div>}
            <p class="muted">{device ? "Your browser processes these decisions locally. First use may download the model."
                : "Sending shares the material below with Google Gemini. Only send content you can share. API charges and Google’s data terms may apply."}</p>
            <div class="case-preview" role="region" aria-label="Material for AI feedback" tabIndex={0}>
                {[data.original, data.opening, data.followup].map((row, i) => row && <section key={i}>
                    <b>{row.prompt}</b>
                    <p>Your answer · {row.selected} {i === 0 && (data.original?.sure ? "(Sure)" : "(Unsure)")}</p>
                    <p>Key · {row.answer}</p><p>{row.explanation}</p>
                </section>)}
            </div>
            {!device && !pending && <label class="stack">Diagnosis Gemini key
                <input class="text" aria-label="Diagnosis Gemini key" ref={input} type="password" autoComplete="off" spellcheck={false} />
                <span class="muted">Use a restricted key on a trusted device. This one-time key is visible to the browser and cleared on send.</span>
            </label>}
            {failure && <p role="alert" class="note bad">{failure}</p>}
            {pending ? <button class="plain" onClick={cancel}>Cancel AI request</button> :
                <button class="plain" onClick={() => void ask()}>{device ? "Investigate on this device" : "Ask Gemini about my reasoning"}</button>}
        </div>}
    </details>;
}

function Decision({ step, prompt, selected, onPick }: {
    step: string; prompt: Probe; selected: number | null; onPick: (index: number) => void;
}) {
    const right = selected === prompt.answer;
    return <section class="case-decision">
        <span class="muted">{step}</span>
        <b>{prompt.prompt}</b>
        {selected === null ? <div class="case-choices">{prompt.choices.map((choice, i) =>
            <button key={i} class="plain" onClick={() => onPick(i)}>{choice}</button>)}</div>
            : <div class={`note ${right ? "good" : "try"}`}>
                <p><b>{right ? "Correct" : "Revisit"} · {prompt.choices[selected]}</b></p>
                {!right && <p>Key · {prompt.choices[prompt.answer]}</p>}
                <p>{prompt.why}</p>
            </div>}
    </section>;
}

export function Run({ item, topic, check, onRecord, visible = true }: Recorder & {
    item: Scenario; topic?: Topic; check?: GradedCheck; visible?: boolean;
}) {
    const [first, pickFirst] = useState<number | null>(null);
    const [second, pickSecond] = useState<number | null>(null);
    const [reason, choose] = useState<Reason | null>(null);
    const [recorded, save] = useState(false);
    const focus = useRef<HTMLDivElement>(null);
    useEffect(() => { if (first !== null || second !== null || recorded) focus.current?.focus(); }, [first, second, recorded]);
    const result = first === null || second === null ? null : outcome(item, first, second);
    const branch = first === item.opening.answer ? "New conditions" : "Recheck the basics";
    return <div class="case-stack">
        <div>
            <span class="muted">{item.id === "lesson" ? "Source practice" : item.id.startsWith("audit-") ? "Illustrative audit case" : "Field case"} · Two decisions</span>
            <h2>{item.title}</h2>
        </div>
        <Decision prompt={item.opening} selected={first} onPick={pickFirst} step="01 · Make a decision" />
        {first !== null && <div ref={second === null ? focus : undefined} tabIndex={-1}>
            <Decision prompt={followUp(item, first)} selected={second} onPick={pickSecond}
                step={item.id === "lesson" ? "02 · Another example" : "02 · " + branch} />
        </div>}
        {result && <div class="case-stack" ref={focus} tabIndex={-1}>
            <p class="case-clue">{result.note} Compare {item.distinction}.</p>
            {item.id.startsWith("audit-") && <AuditModel key={item.id} id={item.id} />}
            {visible && <Diagnostic data={caseEvidence(item, first!, second!, check)} />}
            {recorded ? <p class="note good" role="status">Reflection recorded · {reasons[reason!].label}</p> : <>
                <b>What best describes your reasoning?</b>
                <div class="case-choices">{(Object.keys(reasons) as Reason[]).map((key) =>
                    <button class="plain" key={key} aria-pressed={reason === key} onClick={() => choose(key)}>{reasons[key].label}</button>)}</div>
                {reason && <p class="note" role="status">{reasons[reason].action}</p>}
                {topic ? <>
                    <p class="muted">Save the outcome and your reflection category to this topic. This leaves grades and review dates unchanged.</p>
                    <button class="main" disabled={!reason} onClick={() => {
                        if (recorded || !reason) return;
                        onRecord({ kind: "case", unit: topic.unit, topic: topic.topic, caseId: item.id, right: result.right, reason });
                        save(true);
                    }}>Save reflection</button>
                </> : <p class="muted">This example is outside your lessons. Your reflection stays here.</p>}
            </>}
            <button class="plain" onClick={() => { pickFirst(null); pickSecond(null); choose(null); save(false); }}>Replay case</button>
        </div>}
    </div>;
}

export function CaseLab({ question, chosen, sure, topic, subject, onRecord }: Recorder & {
    question: Question; chosen?: number; sure?: boolean; topic?: TopicPack; subject?: Subject;
}) {
    const [open, setOpen] = useState(false);
    const item = topic && scenarioFor(subject ?? "personal", topic);
    if (!item) return null;
    const check = chosen !== undefined && sure !== undefined ? { question, chosen, sure } : undefined;
    return <details class="card case-panel" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Investigate your answer</summary>
        <Run key={question.id} item={item} topic={topic} check={check} visible={open} onRecord={onRecord} />
    </details>;
}

export function ScenarioStudio({ pack, study, subject, onRecord }: Recorder & {
    bank: Bank; pack: Pack; study: Study; subject: Subject;
}) {
    const entries: { item: Scenario; topic?: TopicPack }[] = [];
    for (const topic of pack.topics) {
        const item = scenarioFor(subject, topic);
        if (item) entries.push({ topic, item });
    }
    // Keep illustrative examples available without attaching evidence to an unrelated lesson.
    if (subject === "personal") {
        for (const item of auditCases) if (!entries.some((entry) => entry.item.id === item.id)) entries.push({ item });
    }
    const [index, select] = useState(0);
    const entry = entries[index];
    if (!entry) return <p>Open a matching lesson pack to begin.</p>;
    const { topic, item } = entry;
    const count = study.signals?.filter((s) => s.kind === "case" && s.caseId === item.id && s.topic === topic?.topic && s.unit === topic.unit).length;
    return <>
        <label class="case-stack"><b>Choose a scenario</b>
            <select class="text" aria-label="Choose a scenario" value={index} onChange={(e) => select(Number(e.currentTarget.value))}>
                {entries.map(({ topic, item }, i) => <option key={i} value={i}>
                    {topic ? item.id === "lesson" ? topic.unit + " · " + topic.topic : item.title + " · " + topic.topic : item.title + " · Example"}
                </option>)}
            </select>
            {topic && <span class="muted">{topic.unit} · {topic.topic} · {count ?? 0} {count === 1 ? "reflection" : "reflections"}</span>}
        </label>
        <section class="card"><Run key={index} topic={topic} item={item} onRecord={onRecord} /></section>
    </>;
}

/** Available before any private study material is loaded. */
export function AuditPreview() {
    const [index, select] = useState(0);
    return <div class="case-stack">
        <p>Try an original internal audit exercise. These illustrative cases are separate from the certification exam and leave your progress unchanged.</p>
        <label class="case-stack"><b>Choose an audit case</b>
            <select class="text" value={index} onChange={(e) => select(Number(e.currentTarget.value))}>
                {auditCases.map((item, i) => <option key={item.id} value={i}>{item.title}</option>)}
            </select>
        </label>
        <Run key={index} item={auditCases[index]} onRecord={() => {}} visible={false} />
    </div>;
}
