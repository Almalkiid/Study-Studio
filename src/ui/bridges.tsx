import { useMemo, useRef, useState } from "preact/hooks";

import { bridgeTopics, flashcardNote, flashReport, practiceFile, prepReport, recallCards, studioSummary,
    type StudioReport, type StudioRow } from "../core/bridges";
import type { Pack } from "../core/pack";
import type { Study } from "../core/rounds";
import { latestSnapshots, snapshotChanged, type SignalInput } from "../core/signals";
import type { Bank } from "../core/types";
import { FileButton, saveFile } from "./parts";
import "./bridges.css";

type Props = {
    bank: Bank; pack: Pack; study: Study; personal: boolean;
    onPractice: (unit: string, topic: string) => void;
    onImport: (signals: SignalInput[]) => void;
};
const fileName = (s: string) => s.replace(/[^\p{L}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 64) || "Study Studio";

/** Show only after expanding so large personal banks do not need a full preview on each map visit. */
export function StudioBridge(props: Props) {
    const [open, setOpen] = useState(false);
    return (
        <details class="studio-bridge" onToggle={(e) => setOpen(e.currentTarget.open)}>
            <summary>Flashcard Studio &amp; Test Prep Studio</summary>
            {open && <Exchange {...props} />}
        </details>
    );
}

const rowId = (row: StudioRow) => JSON.stringify([row.kind, row.unit, row.topic]);

function Exchange({ bank, pack, study, personal, onPractice, onImport }: Props) {
    const topics = useMemo(() => bridgeTopics(pack, bank, study), [pack, bank, study]);
    const weak = topics.filter((t) => t.needsWork).length;
    const [scope, setScope] = useState(weak ? "weak" : "all");
    const [preview, setPreview] = useState<"cards" | "checks">("cards");
    const [report, setReport] = useState<StudioReport | null>(null);
    const [problem, setProblem] = useState("");
    const request = useRef(0);
    const selected = scope === "weak" && !weak ? "all" : scope;
    const lessons = useMemo(() => topics.filter((t) => selected === "all" || (selected === "weak" ? t.needsWork : t.id === selected))
        .map((t) => t.lesson), [selected, topics]);
    const cards = useMemo(() => recallCards(lessons), [lessons]);
    const checks = useMemo(() => personal ? null : practiceFile(bank, lessons), [personal, bank, lessons]);
    const isCards = preview === "cards";
    const items = isCards ? cards : checks?.bank.questions.map((q) =>
        ({ front: q.text, back: q.options[q.answer] + " — " + q.explanation })) ?? [];
    const filename = fileName(pack.subject + (lessons.length === 1 ? " " + lessons[0].topic : scope === "weak" ? " review" : ""));
    const saved = useMemo(() => {
        const ids = new Set(topics.map((t) => t.id));
        const rows = latestSnapshots(study.signals ?? []).filter((s) => ids.has(JSON.stringify([s.unit, s.topic])));
        return new Map(rows.map((row) => [rowId(row), row]));
    }, [study, topics]);
    const updates = report?.rows.filter((row) => snapshotChanged(saved.get(rowId(row)), row)) ?? [];
    const isFlash = report?.rows[0]?.kind === "flash";
    async function importResults(file: File, kind: StudioRow["kind"]) {
        const id = ++request.current;
        setReport(null);
        setProblem("");
        try {
            if (file.size > 32 * 1024 * 1024) throw new Error("Choose a results file up to 32 MB.");
            const text = await file.text();
            if (id !== request.current) return;
            const all = topics.map((t) => t.lesson);
            if (kind === "flash") setReport(flashReport(text, all));
            else {
                const data = prepReport(text, bank, all);
                setReport({ ...data, rows: data.rows.map((row) => ({ kind: "test", ...row })) });
            }
        } catch (err) {
            if (id === request.current) setProblem(err instanceof Error ? err.message : "Could not read this backup.");
        }
    }
    if (!topics.length) return <p class="muted">Open a matching study pack and question file to exchange lessons.</p>;
    return (
        <div class="exchange">
            <h2>Send practice to another studio</h2>
            {!personal && <div class="choices">
                <button aria-pressed={isCards} onClick={() => setPreview("cards")}>Flashcards</button>
                <button aria-pressed={!isCards} onClick={() => setPreview("checks")}>Test questions</button>
            </div>}
            <label class="stack">Choose topics
                <select class="text" value={selected} onChange={(e) => setScope(e.currentTarget.value)}>
                    <option value="all">All topics ({topics.length})</option>
                    {weak > 0 && <option value="weak">Suggested review ({weak})</option>}
                    {topics.map((t) => <option key={t.id} value={t.id}>{t.lesson.unit} · {t.lesson.topic}</option>)}
                </select>
            </label>
            <div class="muted">{isCards
                ? "Place the Markdown note in your Obsidian vault. Flashcard Studio reads the #flashcards tag and creates new cards. Keep existing notes and schedules intact."
                : "In Test Prep Studio, choose New subject → Open a question file. This file includes questions, choices, answers and explanations. It starts with empty progress. Avoid Restore a backup, which replaces progress."}</div>
            {personal && <p class="note">Only the lesson pack supplies these cards. Your imported exam questions stay here.</p>}
            <details class="exchange-preview" key={preview + scope}>
                <summary>Preview {items.length} {isCards ? "cards" : "questions"}</summary>
                <ol>{items.map(({ front, back }, i) => <li key={i}><b>{front}</b><p>{back}</p></li>)}</ol>
            </details>
            <p class="muted">Only export material you have the right to copy. This file contains lesson content and no study history.</p>
            <button class="main" disabled={!items.length} onClick={() => {
                if (isCards) void saveFile(filename + " flashcards.md", flashcardNote(cards));
                else if (checks) void saveFile(filename + " questions.json", JSON.stringify(checks, null, 2));
            }}>{isCards ? "Save Markdown" : "Save question file"}</button>
            <h2>Bring back practice results</h2>
            <p class="muted">Preview a Test Prep Studio backup after completing a set, or open the exported Markdown note after FSRS reviews in Flashcard Studio. Keep the card text and schedule comments intact.</p>
            <FileButton id="prep-results" accept=".json" class="plain" onFiles={([file]) => void importResults(file, "test")}>Open Test Prep results</FileButton>
            <FileButton id="flash-results" accept=".md" class="plain" onFiles={([file]) => void importResults(file, "flash")}>Open reviewed flashcards</FileButton>
            {saved.size > 0 && <details class="exchange-preview">
                <summary>Saved studio results ({saved.size})</summary>
                <ol>{[...saved.values()].map((row) => (
                    <li key={rowId(row)}>
                        <b>{row.topic}</b>
                        <p>{row.kind === "test" ? "Test Prep" : "Flashcards"} · {new Date(row.observedAt).toLocaleDateString()}</p>
                        <p>{studioSummary(row)}</p>
                    </li>
                ))}</ol>
            </details>}
            {problem && <p class="note bad" role="alert">{problem}</p>}
            {report && <div class="exchange-results">
                <b>{report.name}</b>
                <span class="muted" role="status">{isFlash
                    ? "Each reviewed card counts once. Dates show the latest review per topic. Schedules have no accuracy score."
                    : "Lowest first-try accuracy first. Dates show the latest first attempt per topic."}</span>
                {report.skipped > 0 && <p class="note">{report.skipped} {isFlash
                    ? "cards excluded. Check for unreviewed, edited, duplicate, suspended or unsupported cards."
                    : "unmatched or invalid first answers excluded."}</p>}
                <p class="muted">Use topic totals and dates to guide suggestions. Mastery and review dates stay unchanged. Progress backups and sync include saved totals.</p>
                <button class="main" disabled={!updates.length} onClick={() => onImport(updates)}>Use in learning plan</button>
                <span class="muted" role="status">{updates.length
                    ? `${updates.length} of ${report.rows.length} topics will update. Newer saved results stay in place.`
                    : "The plan already has these results or newer ones."}</span>
                {report.rows.map((row) => (
                    <button key={JSON.stringify([row.unit, row.topic])} class="stack plain" onClick={() => onPractice(row.unit, row.topic)}>
                        <span class="muted">{row.unit} · {new Date(row.observedAt).toLocaleDateString()}</span>
                        <b>{row.topic}</b>
                        <span>{studioSummary(row)}</span>
                        <span class="bridge-action">Practise this topic →</span>
                    </button>
                ))}
            </div>}
        </div>
    );
}
