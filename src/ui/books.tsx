import { useEffect, useRef, useState } from "preact/hooks";
import { maxRange, pdfFile, previewBook } from "../books";
import { bookCourse, MAX_LESSONS, type BookLesson } from "../core/book";
import { addPractice, type PracticePair } from "../core/book-practice";
import type { Pack } from "../core/pack";
import type { Bank } from "../core/types";
import { FileButton, Icon } from "./parts";
import { BookPractice } from "./book-practice";
import "./books.css";

type Preview = Awaited<ReturnType<typeof previewBook>>;
type Props = { onCreate: (bank: Bank, pack: Pack) => Promise<void>; onClose: () => void };
const PER_PAGE = 10;

export function BookBuilder({ onCreate, onClose }: Props) {
    const [file, setFile] = useState<File>();
    const [title, setTitle] = useState("");
    const [range, setRange] = useState([1, 100]);
    const [preview, setPreview] = useState<Preview>();
    const [selected, select] = useState(new Set<string>());
    const [approved, setApproved] = useState(new Map<string, PracticePair>());
    const [page, setPage] = useState(0);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState("");
    const [saving, setSaving] = useState(false);
    const job = useRef<AbortController | null>(null);
    const outline = useRef<HTMLElement>(null);
    useEffect(() => () => job.current?.abort(), []);
    useEffect(() => { if (preview) outline.current?.focus(); }, [preview, page]);
    const pdf = pdfFile(file?.name ?? "");
    const unit = pdf ? "page" : "line";
    const lessons = preview?.draft.lessons.map((l) => addPractice(l, approved.get(l.id))) ?? [];
    const chosen = lessons.filter((lesson) => selected.has(lesson.id));
    function change(next: File) {
        setFile(next);
        setRange([1, maxRange(pdfFile(next.name))]);
        setTitle(next.name.replace(/\.[^.]+$/, "").slice(0, 80));
        setPreview(undefined);
        setError("");
    }
    async function inspect() {
        if (!file || job.current) return;
        const work = new AbortController();
        job.current = work;
        setError("");
        setBusy("Reading on this device…");
        try {
            const result = await previewBook(file, range[0], range[1], work.signal, setBusy);
            if (work.signal.aborted) return;
            setPage(0);
            setApproved(new Map());
            setPreview(result);
            select(new Set(result.draft.lessons.slice(0, MAX_LESSONS).map((l) => l.id)));
        } catch (err) {
            if (!work.signal.aborted) setError(err instanceof Error ? err.message : "This book could not be opened.");
        } finally {
            setBusy("");
            job.current = null;
        }
    }
    async function create() {
        if (!preview || saving) return;
        setSaving(true);
        setError("");
        try {
            const { bank, pack } = bookCourse({ ...preview.draft, lessons }, title, selected);
            await onCreate(bank, pack);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save the course. Try again.");
        } finally {
            setSaving(false);
        }
    }
    return (
        <main class="page book-builder">
            <button class="back-subject" disabled={saving} onClick={() => { job.current?.abort(); onClose(); }}>
                <Icon name="back" /> Subjects
            </button>
            <h1>Learn from a book</h1>
            {!preview && <p>Turn a chapter into short readings and recall questions. Your file is processed on this device.</p>}
            {!preview ? (
                <section class="card">
                    <span class="emblem"><Icon name="book" /></span>
                    <div class="stack">
                        <h2>Choose your reading</h2>
                        <p class="muted">PDF with selectable text up to 64 MB, or UTF-8 Markdown or text up to 8 MB. Use material you have permission to study.</p>
                    </div>
                    <FileButton id="book-file" class={file ? "plain" : "main"} accept=".pdf,.md,.markdown,.txt"
                        disabled={!!busy} onFiles={([next]) => change(next)}>{file ? "Choose another file" : "Choose book"}</FileButton>
                    {file && <>
                        <b>{file.name}</b>
                        <div class="stack">
                            <div class="pair">
                                {["First", "Last"].map((label, i) => (
                                    <label key={i} class="stack">{label} {unit}
                                        <input type="number" class="text" min="1" disabled={!!busy}
                                            value={Number.isFinite(range[i]) ? range[i] : ""}
                                            onInput={(e) => setRange(range.map((v, j) => i === j ? e.currentTarget.valueAsNumber : v))} />
                                    </label>
                                ))}
                            </div>
                            <small class="muted">Up to {maxRange(pdf)} {unit}s at a time. Reading stops at the end of your file.</small>
                        </div>
                        {busy ? <>
                            <span role="status">{busy}</span>
                            <button class="plain" onClick={() => job.current?.abort()}>Cancel</button>
                        </> : <button class="main" onClick={() => void inspect()}>Preview lessons</button>}
                    </>}
                </section>
            ) : <>
                <section class="card" ref={outline} tabIndex={-1}>
                    <div class="row">
                        <h2>Check your lessons</h2>
                        <button class="link" disabled={saving} onClick={() => { setPreview(undefined); setError(""); }}>Change range</button>
                    </div>
                    <div class="stack">
                        <b>{file?.name}</b>
                        <span>{pdf ? "Pages" : "Lines"} {preview.from}–{preview.end} of {preview.total}</span>
                        {(preview.empty + preview.draft.skipped > 0) && <span class="muted">
                            {preview.empty > 0 && `Empty pages skipped · ${preview.empty} `}
                            {preview.draft.skipped > 0 && `Short passages skipped · ${preview.draft.skipped}`}
                        </span>}
                    </div>
                    <label class="stack">Course title
                        <input class="text" maxLength={80} value={title} disabled={saving} onInput={(e) => setTitle(e.currentTarget.value)} />
                    </label>
                    <p class="muted">Check these recall questions and excerpts against your book. Extraction can miss or misread text.</p>
                </section>
                <div class="row">
                    <b>{selected.size} of {lessons.length} {lessons.length === 1 ? "lesson" : "lessons"}</b>
                    <button class="link" disabled={saving} onClick={() => select(selected.size ? new Set() : new Set(lessons.slice(0, MAX_LESSONS).map((l) => l.id)))}>
                        {selected.size ? "Clear selection" : lessons.length > MAX_LESSONS ? "Select first 100" : "Select all"}
                    </button>
                </div>
                {lessons.length > MAX_LESSONS && <span class="muted">Select up to {MAX_LESSONS} lessons per course.</span>}
                {lessons.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((lesson) => (
                    <LessonPreview key={lesson.id} lesson={lesson} checked={selected.has(lesson.id)} approved={approved.has(lesson.id)}
                        approve={(pair) => setApproved((before) => {
                            const next = new Map(before);
                            if (pair) next.set(lesson.id, pair);
                            else next.delete(lesson.id);
                            return next;
                        })}
                        disabled={saving || (selected.size >= MAX_LESSONS && !selected.has(lesson.id))}
                        toggle={() => {
                            const next = new Set(selected);
                            if (!next.delete(lesson.id)) next.add(lesson.id);
                            select(next);
                        }} />
                ))}
                {lessons.length > PER_PAGE && <div class="row">
                    <button class="link" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                    <span>{page + 1} / {Math.ceil(lessons.length / PER_PAGE)}</span>
                    <button class="link" disabled={(page + 1) * PER_PAGE >= lessons.length} onClick={() => setPage(page + 1)}>Next</button>
                </div>}
                <div class="foot">
                    <p class="muted">{chosen.reduce((n, l) => n + l.cards.length, 0)} cards · {chosen.reduce((n, l) => n + l.checks.length, 0)} checks · Saves excerpts on this device.</p>
                    <button class="main" disabled={saving || !title.trim() || !selected.size} onClick={() => void create()}>
                        {saving ? "Saving…" : "Create course"}
                    </button>
                </div>
            </>}
            {error && <p class="note bad" role="alert">{error}</p>}
        </main>
    );
}

function LessonPreview({ lesson, checked, disabled, toggle, approved, approve }: {
    lesson: BookLesson; checked: boolean; disabled: boolean; toggle: () => void;
    approved: boolean; approve: (pair?: PracticePair) => void;
}) {
    return (
        <section class="card book-lesson">
            <label class="tick">
                <input type="checkbox" checked={checked} disabled={disabled} onChange={toggle} />
                <span class="stack"><b>{lesson.name}</b><span class="muted">{lesson.location} · {lesson.checks.length} checks</span></span>
            </label>
            <p>{lesson.cards[0].prompt}</p>
            <details>
                <summary>Inspect cards and answers</summary>
                {lesson.cards.map((card) => (
                    <div class="stack" key={card.id}>
                        <span>{card.prompt}</span>
                        {card.kind !== "explain" && <b>{card.choices[card.answer]}</b>}
                        <small class="muted">{card.why}</small>
                    </div>
                ))}
                {lesson.checks.map((q, i) => (
                    <div class="stack" key={i}>
                        <span>{q.text}</span><b>{q.options[q.answer]}</b><small class="muted">{q.explanation}</small>
                    </div>
                ))}
            </details>
            {approved ? <div class="book-approved">
                <span role="status">AI practice approved · 2 extra cards</span>
                <button class="link" disabled={disabled} onClick={() => approve()}>Undo</button>
            </div> : checked && !disabled && <BookPractice lesson={lesson} approve={approve} />}
        </section>
    );
}
