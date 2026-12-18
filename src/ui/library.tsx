import { useEffect, useRef, useState } from "preact/hooks";

import { buildMap, statusOf } from "../core/map";
import { progressFile } from "../core/progress-file";
import { resolveUnits, type Study } from "../core/rounds";
import { courseStorage, load, saveStudy, type Loaded } from "../store";
import { courses } from "../subjects";
import type { Subject } from "../subjects/course";
import { Icon, saveFile } from "./parts";
import "./library.css";

const stores = { personal: { load, saveStudy }, statistics: courseStorage("statistics"), physics: courseStorage("physics") };
type Shelf = Record<Subject, Loaded>;
type Write = "saving" | "saved" | "failed";
const ids = ["statistics", "physics", "personal"] as const;

async function readShelf(): Promise<Shelf> {
    const [personal, statistics, physics] = await Promise.all([stores.personal.load(), stores.statistics.load(), stores.physics.load()]);
    if (personal.bank) personal.study = resolveUnits(personal.study, personal.bank);
    return { personal, statistics: { ...statistics, ...courses.statistics }, physics: { ...physics, ...courses.physics } };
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
    const ticket = useRef({ personal: 0, statistics: 0, physics: 0 });
    useEffect(() => { void readShelf().then(setShelf); }, []);
    const dirty = Object.values(writes).some((w) => w !== "saved");
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
    function update(id: Subject, patch: Partial<Loaded>) {
        setShelf((all) => all && { ...all, [id]: { ...all[id], ...patch } });
    }
    function persist(id: Subject, study: Study) {
        const version = ++ticket.current[id];
        const mark = (state: Write) => {
            if (ticket.current[id] === version) setWrites((all) => ({ ...all, [id]: state }));
        };
        update(id, { study });
        mark("saving");
        void stores[id].saveStudy(study).then(() => mark("saved"), () => mark("failed"));
    }
    return { shelf, writes, update, persist };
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

export function Library({ shelf, writes, onSelect }: {
    shelf: Shelf; writes: Partial<Record<Subject, Write>>; onSelect: (id: Subject) => void;
}) {
    const order = shelf.personal.pack || shelf.personal.bank ? [ids[2], ids[0], ids[1]] : ids;
    return (
        <main class="page library">
            <header class="stack">
                <span class="library-label"><Icon name="book" /> My subjects</span>
                <h1>Study Studio</h1>
                <p>Choose a subject to start or pick up where you left off.</p>
            </header>
            {order.map((id) => {
                const { bank, pack, study } = shelf[id];
                const nodes = bank && pack ? buildMap(bank, pack, id === "personal") : [];
                const status = statusOf(nodes, study, Date.now());
                const stages = nodes.filter((n) => n.kind === "stage" && n.playable);
                const done = stages.filter((n) => status.get(n.id)?.passed).length;
                const review = [...status.values()].filter((s) => s.needsReview || s.due || s.weak).length;
                const title = pack?.subject ?? bank?.name ?? "CIA Part 2";
                const note = id === "statistics" ? "Data, chance and sampling" : id === "physics" ? "Motion, forces and acceleration" : "Your own questions and study pack";
                return (
                    <button key={id} class={`course-cover ${id}`} onClick={() => onSelect(id)}>
                        <Artwork id={id} />
                        <span class="course-type">{id === "personal" ? "File import" : "Starter course  ·  Lab"}</span>
                        <b>{title}</b>
                        <span>{note}</span>
                        <span class="course-action">{writes[id] === "failed" ? "Unsaved progress" : review ? `${review} to review`
                            : !stages.length ? "Open files" : `${done} of ${stages.length} topics passed`} <Icon name="next" /></span>
                    </button>
                );
            })}
            <p class="muted">Each subject has its own progress and backup on this device.</p>
        </main>
    );
}
