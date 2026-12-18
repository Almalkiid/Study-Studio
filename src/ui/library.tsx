import { useEffect, useRef, useState } from "preact/hooks";

import { buildMap, statusOf } from "../core/map";
import { type SignalInput, recordSignals } from "../core/signals";
import { mergeStudy, newEventId, progressFile } from "../core/progress-file";
import { resolveUnits, type Study } from "../core/rounds";
import { courseStorage, load, saveStudy, type Loaded } from "../store";
import { courses } from "../subjects";
import { type BookId, type Subject, isBook } from "../subjects/course";
import { type SavedCourse, courseFile, courseId, listCourses, readCourse, saveCourse, archiveCourse } from "../course-store";
import type { Bank } from "../core/types";
import type { Pack } from "../core/pack";
import { FileButton, Icon, saveFile } from "./parts";
import "./library.css";

const stores = { personal: { load, saveStudy }, statistics: courseStorage("statistics"), physics: courseStorage("physics") };
const bookStores = new Map<BookId, ReturnType<typeof courseStorage>>();
function storage(id: Subject) {
    if (!isBook(id)) return stores[id];
    if (!bookStores.has(id)) bookStores.set(id, courseStorage(id));
    return bookStores.get(id)!;
}
type Shelf = Record<Subject, Loaded>;
type Write = "saving" | "saved" | "failed";
const ids = ["statistics", "physics", "personal"] as const;

async function readShelf(onFailure: () => void): Promise<Shelf> {
    const [personal, statistics, physics] = await Promise.all([stores.personal.load(), stores.statistics.load(), stores.physics.load()]);
    if (personal.bank) personal.study = resolveUnits(personal.study, personal.bank);
    const shelf: Shelf = { personal, statistics: { ...statistics, ...courses.statistics }, physics: { ...physics, ...courses.physics } };
    try {
        const books = await listCourses();
        for (const [id, course] of books) shelf[id] = { ...await storage(id).load(), ...course };
    } catch {
        onFailure();
    }
    return shelf;
}

export const exportProgress = (subject: Subject, study: Study) => {
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    return saveFile(`Study Studio ${subject} ${date}.json`, progressFile(study, now.getTime(), subject));
};

/** Keep unsaved work in memory even if the learner switches courses. */
export function useShelf() {
    const [shelf, setShelf] = useState<Shelf | null>(null);
    const [writes, setWrites] = useState<Partial<Record<Subject, Write>>>({});
    const ticket = useRef(new Map<Subject, number>());
    const latest = useRef(new Map<Subject, Study>());
    const removed = useRef(new Set<Subject>());
    const [unavailable, flag] = useState(false);
    useEffect(() => { void readShelf(() => flag(true)).then(setShelf); }, []);
    const dirty = Object.values(writes).some((w) => w !== "saved");
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
    function update(id: Subject, patch: Partial<Loaded>) {
        if (patch.study) latest.current.set(id, patch.study);
        setShelf((all) => all && { ...all, [id]: { ...all[id], ...patch } });
    }
    function persist(id: Subject, study: Study) {
        const version = (ticket.current.get(id) ?? 0) + 1;
        ticket.current.set(id, version);
        const mark = (state: Write) => {
            if (ticket.current.get(id) === version) setWrites((all) => ({ ...all, [id]: state }));
        };
        update(id, { study });
        mark("saving");
        void storage(id).saveStudy(study).then(() => mark("saved"), () => mark("failed"));
    }
    function record(id: Subject, inputs: SignalInput[]) {
        if (removed.current.has(id) || !shelf?.[id]) return;
        const local = latest.current.get(id) ?? shelf[id].study;
        const history = local.signals ?? [];
        const signals = recordSignals(history, inputs, Date.now(), newEventId);
        if (signals !== history) persist(id, { ...local, signals });
    }
    // The request may have started before another local answer or import.
    function merge(id: Subject, incoming: Study) {
        if (removed.current.has(id) || !shelf?.[id]) return;
        const local = latest.current.get(id) ?? shelf[id].study;
        const bank = shelf[id].bank;
        const combined = mergeStudy(bank ? resolveUnits(local, bank) : local, bank ? resolveUnits(incoming, bank) : incoming);
        persist(id, combined);
        return { added: combined.results.length - local.results.length, signals: (combined.signals?.length ?? 0) - (local.signals?.length ?? 0),
            exams: (combined.exams?.length ?? 0) - (local.exams?.length ?? 0) };
    }
    async function addCourse(bank: Bank, pack: Pack) {
        const course = readCourse(courseFile(bank, pack));
        if (!course) throw new Error("Check the course and its questions before saving.");
        const id = await courseId(course);
        if (!shelf?.[id]) {
            const existing = await storage(id).load();
            if (existing.readFailed) throw new Error("Could not read saved progress. Reopen the app to try again.");
            await saveCourse(id, course);
            removed.current.delete(id);
            update(id, { ...existing, ...course });
        }
        return id;
    }
    async function archive(id: BookId) {
        if (writes[id] === "saving" || writes[id] === "failed") throw new Error("Finish saving progress first.");
        await archiveCourse(id);
        latest.current.delete(id);
        removed.current.add(id);
        setShelf((all) => {
            if (!all) return all;
            const next = { ...all };
            delete next[id];
            return next;
        });
    }
    return { shelf, writes, update, persist, record, merge, addCourse, archive, unavailable };
}

export function SaveNotice({ subject, data, state, retry }: {
    subject: Subject; data: Loaded; state?: Write; retry: () => void;
}) {
    const [compact, setCompact] = useState(false);
    useEffect(() => { if (state !== "failed") setCompact(false); }, [state]);
    if (state === "saving") return <div class="save-chip" role="status">Saving…</div>;
    if (state !== "failed") return null;
    if (compact) return <button class="save-chip unsaved" onClick={() => setCompact(false)}>Unsaved</button>;
    return (
        <div class="save-warning" role="alert">
            <div class="row"><b>Progress is only in memory</b>
                <button class="link" onClick={() => setCompact(true)}>Minimize</button>
            </div>
            <span>{data.readFailed ? "Back up before reopening the app." : "Retry or back up before closing this tab."}</span>
            <div class="row">
                {!data.readFailed && <button class="plain" onClick={retry}>Retry save</button>}
                <button class="plain" onClick={() => void exportProgress(subject, data.study)}>Back up now</button>
            </div>
        </div>
    );
}

function Artwork({ id }: { id: Subject }) {
    return (
        <svg class="cover-art" viewBox="0 0 160 150" aria-hidden="true" fill="none" stroke="currentColor">
            {id === "statistics" ? <>
                {[0, 1, 2, 3].map((i) => <path key={i} d={`M15 ${38 + i * 24}h132`} opacity=".16" stroke-dasharray="3 4" />)}
                {[24, 46, 67, 92, 77, 42].map((h, i) => <rect key={i} x={19 + i * 21} y={124 - h} width="15" height={h} rx="5" fill="currentColor" opacity={0.26 + i * 0.11} stroke="none" />)}
                <path d="M13 85L43 58 67 65 96 24 136 42" stroke="#fff" stroke-width="2.8" strokeLinejoin="round" />
                {[[13,85],[43,58],[67,65],[96,24],[136,42]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="4.5" fill="#fbce62" stroke="#123f47" stroke-width="2" />)}
            </> : id === "physics" ? <>
                {[-55, 5, 65].map((angle) => <ellipse key={angle} transform={`rotate(${angle} 80 75)`} cx="80" cy="75" rx="70" ry="24" stroke-width="2" opacity=".8" />)}
                <circle cx="80" cy="75" r="15" fill="#fbce62" stroke="none" />
                <circle cx="75" cy="70" r="5" fill="#fff" stroke="none" opacity=".6" />
                {[[150,81],[40,132],[51,12]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="6" stroke="none" fill="white" />)}
            </> : <g transform="rotate(10 80 75)" stroke-width="3" stroke-linecap="round">
                <rect x="37" y="24" width="81" height="102" rx="11" fill="currentColor" fill-opacity=".2" />
                <path d="M54 47h46M54 64h30M54 81h14" />
                <circle cx="103" cy="98" r="27" fill="#24498f" stroke="#fff" />
                <path d="m90 98 9 9 17-19" stroke="#fbce62" stroke-width="5" />
            </g>}
        </svg>
    );
}

export function Library({ shelf, writes, onSelect, onBuild, onAdd, unavailable }: {
    shelf: Shelf; writes: Partial<Record<Subject, Write>>; onSelect: (id: Subject) => void;
    onBuild: () => void; onAdd: (bank: Bank, pack: Pack) => Promise<void>; unavailable: boolean;
}) {
    const order: Subject[] = [...Object.keys(shelf).filter(isBook),
        ...(shelf.personal.pack || shelf.personal.bank ? [ids[2], ids[0], ids[1]] : ids)];
    const [preview, setPreview] = useState<SavedCourse | null>(null);
    const [problem, warn] = useState("");
    const restore = async (file: File) => {
        setPreview(null);
        warn("");
        try {
            if (file.size > 32 * 1024 * 1024) throw new Error();
            const course = readCourse(await file.text());
            if (!course) throw new Error();
            setPreview(course);
        } catch {
            warn("Choose a Study Studio course JSON file under 32 MB. Restore progress inside its subject.");
        }
    };
    return (
        <main class="page library">
            <header class="stack">
                <span class="library-label"><Icon name="book" /> My subjects</span>
                <h1>Study Studio</h1>
                <p>Choose a subject to start or pick up where you left off.</p>
            </header>
            <button class="build-book" onClick={onBuild}>
                <span class="glyph"><Icon name="add" /></span>
                <span class="stack"><b>Create from a book</b><span class="muted">PDF, Markdown or text · On this device</span></span>
                <Icon name="next" />
            </button>
            {unavailable && <p class="note bad" role="alert">Saved books could not be loaded. Reopen the app to try again.</p>}
            {order.map((id) => {
                const { bank, pack, study } = shelf[id];
                const nodes = bank && pack ? buildMap(bank, pack, id === "personal") : [];
                const status = statusOf(nodes, study, Date.now());
                const stages = nodes.filter((n) => n.kind === "stage" && n.playable);
                const done = stages.filter((n) => status.get(n.id)?.passed).length;
                const review = [...status.values()].filter((s) => s.needsReview || s.due || s.weak).length;
                const title = pack?.subject ?? bank?.name ?? "CIA Part 2";
                const note = id === "statistics" ? "Data, chance and sampling" : id === "physics" ? "Motion, forces and acceleration" : isBook(id) ? `${stages.length} topics · ${bank?.questions.length} checks` : "Your own questions and study pack";
                return (
                    <button key={id} class={`course-cover ${isBook(id) ? "book-course" : id}`} onClick={() => onSelect(id)}>
                        <Artwork id={id} />
                        <span class="course-type">{isBook(id) ? "My book" : id === "personal" ? "File import" : "Starter course  ·  Lab"}</span>
                        <b>{title}</b>
                        <span>{note}</span>
                        <span class="course-action">{writes[id] === "failed" ? "Unsaved progress" : review ? `${review} to review`
                            : !stages.length ? "Open files" : `${done} of ${stages.length} topics passed`} <Icon name="next" /></span>
                    </button>
                );
            })}
            <FileButton id="course-file" class="plain" accept=".json" onFiles={([file]) => void restore(file)}>Open saved course</FileButton>
            {problem && <p role="alert" class="note bad">{problem}</p>}
            {preview && <section class="card">
                <h2>{preview.pack.subject}</h2>
                <p>{preview.pack.topics.length} topics · {preview.bank.questions.length} check questions</p>
                <p class="muted">Store these lessons on this device. If you already have this course it will open with its progress.</p>
                <button class="main" onClick={() => void onAdd(preview.bank, preview.pack).catch(() => warn("Could not save this course. Check available browser storage."))}>Open course</button>
                <button class="plain" onClick={() => setPreview(null)}>Cancel</button>
            </section>}
            <p class="muted">Each subject has its own progress and backup on this device.</p>
        </main>
    );
}
