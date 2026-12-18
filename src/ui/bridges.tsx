import { useMemo, useRef, useState } from "preact/hooks";

import { bridgeTopics, flashcardNote, practiceFile, prepReport, recallCards } from "../core/bridges";
import type { Pack } from "../core/pack";
import type { Study } from "../core/rounds";
import type { Bank } from "../core/types";
import { FileButton, saveFile } from "./parts";
import "./bridges.css";

type Props = {
    bank: Bank; pack: Pack; study: Study; personal: boolean;
    onPractice: (unit: string, topic: string) => void;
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

function Exchange({ bank, pack, study, personal, onPractice }: Props) {
    const topics = useMemo(() => bridgeTopics(pack, bank, study), [pack, bank, study]);
    const weak = topics.filter((t) => t.needsWork).length;
    const [scope, setScope] = useState(weak ? "weak" : "all");
    const [preview, setPreview] = useState<"cards" | "checks">("cards");
    const [report, setReport] = useState<ReturnType<typeof prepReport> | null>(null);
    const [problem, setProblem] = useState("");
    const request = useRef(0);
    const lessons = useMemo(() => topics.filter((t) => scope === "all" || (scope === "weak" ? t.needsWork : t.id === scope))
        .map((t) => t.lesson), [scope, topics]);
    const cards = useMemo(() => recallCards(lessons), [lessons]);
    const checks = useMemo(() => personal ? null : practiceFile(bank, lessons), [personal, bank, lessons]);
    const isCards = preview === "cards";
    const items = isCards ? cards : checks?.bank.questions.map((q) =>
        ({ front: q.text, back: q.options[q.answer] + " — " + q.explanation })) ?? [];
    const filename = fileName(pack.subject + (lessons.length === 1 ? " " + lessons[0].topic : scope === "weak" ? " review" : ""));
    async function importResults(file: File) {
        const id = ++request.current;
        setReport(null);
        setProblem("");
        try {
            const text = await file.text();
            if (id === request.current) setReport(prepReport(text, bank, topics.map((t) => t.lesson)));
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
                <select class="text" value={scope} onChange={(e) => setScope(e.currentTarget.value)}>
                    <option value="all">All topics ({topics.length})</option>
                    {weak > 0 && <option value="weak">Missed or unsure ({weak})</option>}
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
            <h2>Review Test Prep results</h2>
            <span class="muted">Choose a Test Prep Studio backup after completing a set. Compare first attempts across this course. Results stay in this panel and do not change mastery or review dates.</span>
            <FileButton id="prep-results" accept=".json" class="plain" onFiles={([file]) => void importResults(file)}>Open Test Prep results</FileButton>
            {problem && <p class="note bad" role="alert">{problem}</p>}
            {report && <div class="exchange-results">
                <b>{report.name}</b>
                <span class="muted" role="status">Lowest first-try accuracy first. Dates show the latest first attempt per topic.</span>
                {report.skipped > 0 && <p class="note">{report.skipped} unmatched or invalid first answers excluded.</p>}
                {report.rows.map((row) => (
                    <button key={JSON.stringify([row.unit, row.topic])} class="stack plain" onClick={() => onPractice(row.unit, row.topic)}>
                        <span class="muted">{row.unit} · {new Date(row.observedAt).toLocaleDateString()}</span>
                        <b>{row.topic}</b>
                        <span>{row.correct}/{row.attempted} correct · {row.unsure} unsure</span>
                        <span class="bridge-action">Practise this topic →</span>
                    </button>
                ))}
            </div>}
        </div>
    );
}
