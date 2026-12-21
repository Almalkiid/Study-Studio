import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { buildMap, examPasses, examRule, finishExam, type MapNode, missedTopics, pickExam, statusOf } from "../core/map";
import { type Card, type CardKind, type Pack, cardImage, readPackFile } from "../core/pack";
import { DAILY_GOAL, type ExamResult, finishRound, type Round, roundsToday, resolveUnits, stageRound, type Study } from "../core/rounds";
import { newEventId, readProgressFile } from "../core/progress-file";
import { dayOf } from "../core/score";
import type { Bank, Question } from "../core/types";

import { type Loaded, openQuestionFile, savePack } from "../store";
import { isBook, isBuiltIn, type Subject } from "../subjects/course";
import { courseFile } from "../course-store";
import { buildGraph } from "../core/graph";
import { conceptProgress } from "../core/learning";
import { BookBuilder } from "./books";
import type { SignalInput } from "../core/signals";
import { Coach } from "./coach";
import { AuditPreview, CaseLab } from "./cases";
import { LearningNav, Workspace, type Activity } from "./workspace";
import { Tutor } from "./tutor";
import { LessonLab } from "./simulations";
import { StudioBridge } from "./bridges";
import { ProgressSync } from "./sync";
import { ConceptPanel, NextReview, Foundation } from "./concepts";
import { exportProgress, Library, SaveNotice, useShelf } from "./library";
import { Lab } from "./labs";
import { Bloom, FileButton, Icon, IconButton, saveFile } from "./parts";
import { Scenery } from "./scenery";

const letter = (i: number) => "ABCDEFGH"[i];

export function mount(root: Element) {
    render(<App />, root);
}

type Screen =
    | { name: "map" }
    | { name: "lab" }
    | { name: "workspace"; active: Activity; focus?: Round["topic"] }
    | { name: "feed"; round: Round }
    | { name: "check"; round: Round }
    | { name: "exam"; node: MapNode; questions: Question[] }
    | { name: "exam-done"; node: MapNode; result: ExamResult }
    | { name: "done" };

function App() {
    const { shelf, writes, persist, update, record, merge, addCourse, archive, unavailable } = useShelf();
    const [building, setBuilding] = useState(false);
    const [subject, select] = useState<Subject | null>(null);
    useEffect(() => { scrollTo(0, 0); }, [subject, building]);
    if (!shelf) return <main class="page"><p role="status">Opening subjects…</p></main>;
    const create = async (bank: Bank, pack: Pack) => {
        const id = await addCourse(bank, pack);
        setBuilding(false);
        select(id);
    };
    if (building) return <BookBuilder onClose={() => setBuilding(false)} onCreate={create} />;
    if (!subject || !shelf[subject]) return <Library shelf={shelf} writes={writes} onSelect={select} onBuild={() => setBuilding(true)}
        unavailable={unavailable} onAdd={create} />;
    const data = shelf[subject];
    return <>
        <Session key={subject} data={data} subject={subject} onExit={() => select(null)}
            onMerge={(next) => merge(subject, next)} onImport={(inputs) => record(subject, inputs)}
            onArchive={async () => { if (isBook(subject)) { await archive(subject); select(null); } }}
            update={(patch) => update(subject, patch)} keep={(next) => persist(subject, next)} />
        <SaveNotice subject={subject} data={data} state={writes[subject]} retry={() => persist(subject, data.study)} />
    </>;
}

interface Actions {
    onMerge: (s: Study) => { added: number; exams: number; signals: number } | undefined;
    onArchive: () => Promise<void>;
    onImport: (inputs: SignalInput[]) => void;
}

function Session({ data, subject, onExit, update, keep, onMerge, onArchive, onImport }: Actions & {
    data: Loaded; subject: Subject; onExit: () => void; update: (patch: Partial<Loaded>) => void; keep: (study: Study) => void;
}) {
    const [screen, setScreen] = useState<Screen>({ name: "map" });
    useEffect(() => { scrollTo(0, 0); }, [screen]);
    const { bank, study, pack, readFailed } = data;
    const play = (node: MapNode) => {
        if (bank === null) return;
        if (node.kind === "stage") setScreen({ name: "feed", round: stageRound(node.topic!, bank, study, Date.now()) });
        else {
            const questions = pickExam(bank, node, study);
            if (questions.length) setScreen({ name: "exam", node, questions });
        }
    };
    const playCurrent = () => {
        if (bank === null || pack === null) return setScreen({ name: "map" });
        const nodes = buildMap(bank, pack, subject === "personal");
        const status = statusOf(nodes, study, Date.now());
        const node = nodes.find((n) => status.get(n.id)?.current);
        if (node === undefined) setScreen({ name: "map" });
        else play(node);
    };
    const finish = (round: Round, right: boolean, sure: boolean) => {
        const next = finishRound(study, round, { topic: round.topic.topic, questionId: round.question!.id, right, sure, at: Date.now(), eventId: newEventId() });
        keep(next);
        return next;
    };
    const toMap = () => setScreen({ name: "map" });

    const onOpen = (active: Activity) => setScreen({ name: "workspace", active });
    const onRecord = (signal: SignalInput) => onImport([signal]);
    if (screen.name === "workspace" && bank && pack) {
        return <Workspace active={screen.active} focus={screen.focus} onOpen={onOpen} onBack={toMap}
            subject={subject} bank={bank} pack={pack} study={study} onRecord={onRecord}
            onPlay={(unit, topic) => {
                const node = buildMap(bank, pack, subject === "personal").find((n) =>
                    n.kind === "stage" && n.playable && n.unit === unit && n.topicName === topic);
                if (node) play(node);
            }} />;
    }
    if (screen.name === "lab" && isBuiltIn(subject)) return <Lab subject={subject} onClose={toMap} />;
    if (screen.name === "feed") return <Feed round={screen.round} book={pack?.source ?? "Book"} onDone={() => setScreen({ name: "check", round: screen.round })} onClose={toMap} />;
    if (screen.name === "check") {
        return <Check bank={bank!} subject={subject} onRecord={onRecord} round={screen.round} onAnswer={finish}
            explore={(active) => setScreen({ name: "workspace", active, focus: screen.round.topic })}
            onNext={(after) => setScreen(roundsToday(after, Date.now()) === DAILY_GOAL ? { name: "done" } : { name: "map" })} />;
    }
    if (screen.name === "exam") {
        return <Exam node={screen.node} questions={screen.questions} onClose={toMap} onFinish={(result) => {
            keep(finishExam(study, result));
            setScreen({ name: "exam-done", node: screen.node, result });
        }} />;
    }
    if (screen.name === "exam-done") return <ExamDone bank={bank!} node={screen.node} result={screen.result} onMap={toMap} onAgain={() => play(screen.node)} />;
    if (screen.name === "done") return <Done study={study} onMore={playCurrent} onHome={toMap} />;
    return <Home onOpen={onOpen} onImport={onImport} bank={bank} study={study} pack={pack} readFailed={readFailed} onPlay={play}
        subject={subject} onExit={onExit} onMerge={onMerge} onArchive={onArchive} onLab={() => setScreen({ name: "lab" })}
        onBank={(b) => update({ bank: b, study: resolveUnits(study, b) })}
        onPack={(p) => update({ pack: p })} />;
}

/** Days in a row with a finished round. Today does not break it until it is over. */
function streak(study: Study, now: number): number {
    const days = new Set(study.results.map((r) => dayOf(r.at)));
    let day = dayOf(now);
    if (!days.has(day)) day--;
    let count = 0;
    while (days.has(day--)) count++;
    return count;
}

function Home({ bank, study, pack, readFailed, onPlay, onBank, onPack, subject, onExit, onLab, onMerge, onArchive, onOpen, onImport }: Actions & {
    onOpen: (id: Activity) => void;
    subject: Subject; onExit: () => void; onLab: () => void;
    bank: Bank | null; study: Study; pack: Pack | null; readFailed: boolean; onPlay: (n: MapNode) => void; onBank: (b: Bank) => void; onPack: (p: Pack) => void;
}) {
    const [confirm, setConfirm] = useState(false);
    const [notice, setNotice] = useState("");
    const [temporaryBank, setTemporaryBank] = useState(false);
    const [opened, setOpened] = useState<{ text: string; ok: boolean } | null>(null);
    const [restored, setRestored] = useState<{ text: string; ok: boolean } | null>(null);
    const now = Date.now();
    const today = roundsToday(study, now);
    return (
        <main class="page map-page">
            <header class="row">
                <button class="back-subject" onClick={onExit}><Icon name="back" /> Subjects</button>
                <div class="row">
                    {bank && pack && <button class="file-shortcut" onClick={() => {
                        const item = document.querySelector<HTMLDetailsElement>(".concept-panel");
                        if (item) { item.open = true; item.scrollIntoView(); item.querySelector("summary")?.focus(); }
                    }}>Concepts</button>}
                    <button class="file-shortcut" onClick={() => document.getElementById("files")?.scrollIntoView()}>My files</button>
                </div>
            </header>
            <h1>{pack?.subject ?? bank?.name ?? "CIA Part 2"}</h1>
            <section class="hero home-hero">
                <div class="row" style={{ alignItems: "center" }}>
                    <GoalRing done={today} />
                    <div class="stack" style={{ flex: 1, gap: "6px" }}>
                        <span class="big">{today >= DAILY_GOAL ? "Goal reached" : today === 0 ? "Ready when you are" : `${DAILY_GOAL - today} to go`}</span>
                        <span class="muted">Aim for {DAILY_GOAL} rounds today. Reviews count too.</span>
                        <span class="streak"><Glyph d={FLAME} />{streak(study, now)} day streak</span>
                    </div>
                </div>
            </section>
            {bank && pack && <LearningNav onOpen={onOpen} />}
            {isBuiltIn(subject) && (
                <button class="open-lab" onClick={onLab}>
                    <span class="glyph"><Icon name="spark" /></span>
                    <span class="stack"><span class="topic-line">Interactive lab</span>
                        <b>{subject === "statistics" ? "Explore mean and median" : "Experiment with force and mass"}</b>
                    </span><Icon name="next" />
                </button>
            )}
            {readFailed && <p class="note bad">Your saved progress could not be read. Nothing will be saved until you reopen the app.</p>}
            {temporaryBank && <p class="note bad" role="alert">Your question file is open for this session. This device could not save it. Reopen the file next time.</p>}
            {subject === "personal" && (!bank || !pack) && <details class="card audit-preview">
                <summary>Try two audit scenarios</summary>
                <AuditPreview />
            </details>}
            {bank === null ? (
                <section class="card">
                    <span class="emblem"><Icon name="file" /></span>
                    <div class="stack"><h2>Open your question file</h2>
                        <span class="muted">The map and its exams come from your own bank: Test Prep Studio's question file (.json).</span></div>
                    {notice !== "" && <p class="note bad">{notice}</p>}
                    <FileButton id="bank" accept=".json" class="main" onFiles={([file]) => void (async () => {
                        const b = await openQuestionFile(await file.text(), () => setTemporaryBank(true));
                        if (b === null) setNotice("That is not a Test Prep Studio question file.");
                        else onBank(b);
                    })()}>Choose file</FileButton>
                </section>
            ) : pack === null ? (
                <section class="card">
                    <span class="emblem"><Icon name="book" /></span>
                    <div class="stack"><h2>Open your study pack</h2>
                        <span class="muted">The cards are not part of the app. Tap "Open a study pack" below and choose your pack file (.json). Your progress stays as it is.</span></div>
                </section>
            ) : <SagaMap subject={subject} bank={bank} study={study} pack={pack} onPlay={onPlay} />}
            <section class="card files" id="files">
                <div class="stack"><h2>Your files</h2>
                    <span class="muted">Backups contain progress for this subject only. Keep a copy somewhere safe.</span></div>
                {opened !== null && <p class={opened.ok ? "note" : "note bad"}>{opened.text}</p>}
                {restored !== null && <p class={restored.ok ? "note" : "note bad"}>{restored.text}</p>}
                {bank && pack && <StudioBridge onImport={onImport} bank={bank} pack={pack} study={study} personal={subject === "personal"}
                    onPractice={(unit, topic) => {
                        const node = buildMap(bank, pack, subject === "personal").find((n) => n.playable && n.unit === unit && n.topicName === topic);
                        if (node) onPlay(node);
                    }} />}
                {bank && !readFailed && <ProgressSync key={subject} subject={subject} bank={bank} study={study} onMerge={onMerge} />}
                {bank && pack && isBook(subject) && <>
                    <div class="stack">
                        <h2>Private course</h2>
                        <p class="muted">Save your lessons and excerpts to open this course on another device. Transfer progress separately using sync or a backup.</p>
                    </div>
                    <button class="plain" onClick={() => void saveFile(`Study Studio course ${subject.slice(5, 13)}.json`, courseFile(bank, pack))}>Save course file</button>
                    {confirm ? <div class="stack">
                        <p>Remove the lessons and excerpts from this browser? Your progress stays here. To reopen them, you will need the saved course file or the same source and selection.</p>
                        <button class="plain" onClick={() => void onArchive().catch(() => setOpened({ text: "Could not remove this course. Check that your progress has been saved.", ok: false }))}>Remove lessons</button>
                        <button class="link" onClick={() => setConfirm(false)}>Cancel</button>
                    </div> : <button class="link" onClick={() => setConfirm(true)}>Remove from library</button>}
                </>}
                <div class="file-tiles">
                    {subject === "personal" && <FileButton id="pack" accept=".json" class="tile tile-green" onFiles={([file]) => void (async () => {
                        const read = readPackFile(await file.text());
                        if ("problem" in read) return setOpened({ text: read.problem, ok: false });
                        if (bank) {
                            const keys = new Set(bank.questions.map((q) => JSON.stringify([q.unit, q.topic])));
                            if (!read.pack.topics.some((t) => keys.has(JSON.stringify([t.unit, t.topic])))) {
                                return setOpened({ text: "No topic in this pack matches your question file. Your existing pack is unchanged.", ok: false });
                            }
                        }
                        const kept = await savePack(read.pack).then(() => true, () => false);
                        onPack(read.pack);
                        const opened = `Opened ${read.pack.subject}: ${read.pack.topics.length} topics.`;
                        setOpened(kept ? { text: opened, ok: true } : { text: `${opened} This device could not keep it, so open it again next time.`, ok: false });
                    })()}><Tile icon="book" title="Open a study pack" hint="Load the cards you study" /></FileButton>}
                    <button class="tile tile-blue" onClick={() => void exportProgress(subject, study)}>
                        <Tile icon="save" title="Back up my progress" hint="Save a copy to Files or Drive" />
                    </button>
                    <FileButton id="restore" accept=".json" class="tile tile-orange" onFiles={([file]) => void (async () => {
                        const backup = readProgressFile(await file.text(), subject);
                        if (backup === null) return setRestored({ text: "Choose a valid progress backup for this subject.", ok: false });
                        const counts = onMerge(backup);
                        if (!counts) return;
                        const { added, exams, signals } = counts;
                        const extra = signals ? ` plus ${signals} coaching update${signals === 1 ? "" : "s"}` : "";
                        setRestored({ text: `Merged ${added} ${added === 1 ? "round" : "rounds"} and ${exams} ${exams === 1 ? "assessment" : "assessments"}${extra} into this session.`, ok: true });
                    })()}><Tile icon="restore" title="Restore from a backup" hint="Bring back a saved copy" /></FileButton>
                </div>
            </section>
        </main>
    );
}

/** One row of the files card: a coloured coin, what it does, and a chevron. */
const Tile = ({ icon, title, hint }: { icon: "book" | "save" | "restore"; title: string; hint: string }) => (
    <>
        <span class="coin"><Icon name={icon} /></span>
        <span class="stack tile-text"><b>{title}</b><span class="muted">{hint}</span></span>
        <span class="chev"><Icon name="next" /></span>
    </>
);

const WORLD_ICON = "M3 20h18M5 20V9l4-3 4 3v11M13 20v-7l3-2 3 2v7M8 12h2M8 16h2";
const TOWER = "M6 21V9h12v12M4 9h16M7 9V5h2v2h2V5h2v2h2V5h2v4M10 21v-4a2 2 0 0 1 4 0v4";
const CROWN = "M3 8l4 4 5-7 5 7 4-4-2 11H5zM5 21h14";
const STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z";
const REPEAT = "M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5";
const SHIFT = [0, 1, 2, 1, 0, -1, -2, -1];
const WORLD_LAND = ["Forest", "Coast", "Highlands"];
const shortUnit = (unit: string) => unit.replace(/^Study Unit (\d+): /, "Unit $1 · ");

/** The path: worlds (sections), areas (units) with their stages (topics) and a boss, a tower per world, the castle last. */
function SagaMap({ subject, bank, study, pack, onPlay }: { subject: Subject; bank: Bank; study: Study; pack: Pack; onPlay: (n: MapNode) => void }) {
    const [open, setOpen] = useState<string | null>(null);
    const [, refresh] = useState(0);
    useEffect(() => {
        const update = () => { if (document.visibilityState === "visible") refresh(Date.now()); };
        const timer = window.setInterval(update, 60_000);
        document.addEventListener("visibilitychange", update);
        return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
    }, []);
    const now = Date.now();
    const nodes = buildMap(bank, pack, subject === "personal");
    const status = statusOf(nodes, study, now);
    const byLesson = new Map(nodes.flatMap((n) => {
        const progress = status.get(n.id)?.progress;
        return n.topic && progress ? [[n.topic, { progress, node: n }] as const] : [];
    }));
    const graph = buildGraph(subject, pack, bank, study, now,
        new Map([...byLesson].map(([lesson, value]) => [lesson, value.progress])));
    const foundation = (n: MapNode) => {
        const parent = n.topic && graph.foundation(n.topic);
        return parent ? byLesson.get(parent.lesson)?.node : undefined;
    };
    const current = nodes.find((n) => status.get(n.id)?.current);
    const reviews = nodes.filter((n) => {
        const st = status.get(n.id)!;
        return st.unlocked && (st.due || st.progress?.mastery === "Needs review");
    });
    const showOnMap = () => document.querySelector(".node.current")?.scrollIntoView({ block: "center" });
    const reason = (n: MapNode) => {
        const st = status.get(n.id)!;
        if (st.progress && st.progress.state !== "new") return st.progress.reason;
        return n.kind === "stage" ? shortUnit(n.unit!) : `${examRule(n, bank).size} questions · Practice challenge`;
    };
    const worlds = [...new Set(nodes.map((n) => n.world))];
    return (
        <>
        {current && (
            <section class="card next-up">
                <div class="row"><span class="topic-line">Up next</span><button class="link" onClick={showOnMap}>Find on map</button></div>
                <h2>{current.topicName ?? EXAM_NAME[current.kind]}</h2>
                <span class="muted">{reason(current)}</span>
                <Foundation foundation={foundation} current={current} status={status} onPlay={onPlay} />
                <button class="main" onClick={() => onPlay(current)}>{reviews.includes(current) ? "Start review" : current.kind === "stage" ? "Start round" : "Start challenge"}</button>
            </section>
        )}
        <ConceptPanel foundation={foundation} subject={subject} nodes={nodes} status={status} onPlay={onPlay} now={now} />
        {reviews.length > 0 && (
            <details class="card review-list">
                <summary>{reviews.length} {reviews.length === 1 ? "topic" : "topics"} to review</summary>
                {reviews.map((n) => <button class="row" key={n.id} onClick={() => onPlay(n)}>
                    <span class="stack"><b>{n.topicName}</b><span class="muted">{reason(n)}</span></span><Icon name="next" />
                </button>)}
            </details>
        )}
        <div class="saga" onClick={(e) => { if (!(e.target as Element).closest(".stop")) setOpen(null); }}>
            {!current && <p class="note centred">{nodes.some((n) => n.playable)
                ? "All available stops cleared. You can replay any passed stage." : "This pack has no topics matching your question file."}</p>}
            {worlds.map((w) => {
                const own = nodes.filter((n) => n.world === w);
                const passed = own.filter((n) => n.playable && status.get(n.id)!.passed).length;
                const stars = own.reduce((sum, n) => sum + status.get(n.id)!.stars, 0);
                let lastUnit: string | null = null;
                return (
                    <section class={`world world-${w % 3}`} key={w}>
                        <header class="world-banner">
                            <span class="glyph"><Glyph d={WORLD_ICON} /></span>
                            <div class="stack" style={{ gap: "2px", flex: 1 }}>
                                <span class="topic-line">World {w + 1} · {WORLD_LAND[w % 3]}</span>
                                <b>{own[0].worldName}</b>
                            </div>
                            <span class="world-count">{passed}/{own.length}<small><Glyph d={STAR} />{stars}</small></span>
                        </header>
                        <div class="path">
                            {own.map((n, i) => {
                                const st = status.get(n.id)!;
                                const area = n.unit !== null && n.unit !== lastUnit;
                                if (n.unit !== null) lastUnit = n.unit;
                                const state = !n.playable ? "soon" : st.current ? "current" : st.passed ? "passed" : st.unlocked ? "open" : "locked";
                                const shift = SHIFT[i % SHIFT.length];
                                const side = shift > 0 || (shift === 0 && i % 16 < 8) ? "left" : "right";
                                const title = n.kind === "boss" ? `Boss · ${shortUnit(n.unit!).split(" · ")[0]}` : n.kind === "tower" ? `World tower · ${n.worldName}`
                                    : n.kind === "castle" ? "Final castle · Practice set" : `Stage ${n.number} · ${n.topicName}`;
                                const review = st.due || st.progress?.mastery === "Needs review";
                                const icon = state === "locked" || state === "soon" ? (n.kind === "stage" ? STAR : n.kind === "castle" ? CROWN : TOWER)
                                    : n.kind === "castle" ? CROWN : n.kind !== "stage" ? TOWER : review ? REPEAT : STAR;
                                return (
                                    <div key={n.id} class="stop-wrap">
                                        {area && <div class="area"><span>{shortUnit(n.unit!)}</span></div>}
                                        {n.kind === "castle" && <div class="area"><span>The final exam</span></div>}
                                        <div class={`scenery ${side}`} aria-hidden="true"><Scenery world={w} index={i} /></div>
                                        {i % 3 === 0 && <div class={`scenery small ${side}`} aria-hidden="true"><Scenery world={w} index={i + 3} /></div>}
                                        <div class={`stop${open === n.id ? " opened" : ""}${i === own.length - 1 ? " top" : ""}`} style={{ transform: `translateX(${shift * 48}px)`, "--shift": `${shift * 48}px` }}>
                                            {st.current && open !== n.id && <span class="start-bubble">{review ? "Review" : n.kind === "stage" ? "Start" : "Take it"}</span>}
                                            <button class={`node ${n.kind} ${state}${review ? " due" : ""}`} aria-label={review ? `${title} · ${reason(n)}` : title} aria-expanded={open === n.id}
                                                onClick={() => setOpen(open === n.id ? null : n.id)}>
                                                <span class="face"><Glyph d={icon} /></span>
                                            </button>
                                            {n.kind === "stage" && st.passed && (
                                                <span class="stars">{[1, 2, 3].map((k) => <i key={k} class={k <= st.stars ? "on" : ""}><Glyph d={STAR} /></i>)}</span>
                                            )}
                                            {open === n.id && (
                                                <div class={`pop ${state}`} role="dialog" aria-label={title}>
                                                    <b>{title}</b>
                                                    <span class="muted">
                                                        {n.shortfall ? `Needs ${n.shortfall.required} distinct questions. This bank has ${n.shortfall.available} available.`
                                                        : state === "soon" ? (n.unit === null ? "Opens once every unit before it has cards." : "Its cards are coming.")
                                                            : state === "locked" ? "Locked. Pass the stop before it first."
                                                                : n.kind === "stage" ? (review ? reason(n) : st.passed ? `Passed with ${st.stars} of 3 stars. Play it again any time.` : "Guess, learn, then one exam question.")
                                                                    : n.kind === "boss" ? "5 mixed questions from this unit. 4 right to pass."
                                                                        : n.kind === "tower" ? "Mixed questions from the whole world. 80% to pass."
                                                                            : "100 practice questions. The in-app goal is 75%."}
                                                    </span>
                                                    {(state === "current" || state === "passed" || state === "open") && (
                                                        <button class="main" onClick={() => onPlay(n)}>{n.kind === "stage" ? (st.passed ? "Practise again" : "Start") : st.passed ? "Take it again" : "Take it"}</button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                );
            })}
        </div>
        </>
    );
}

const KIND: Record<CardKind, { label: string; icon: string }> = {
    explain: { label: "Quick idea", icon: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" },
    myth: { label: "Myth or fact?", icon: "M12 4v16M8 20h8M5 8h14M5 8l-3 6a3 3 0 0 0 6 0zM19 8l-3 6a3 3 0 0 0 6 0z" },
    pick: { label: "Pick one", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01" },
    scenario: { label: "What would you do?", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z" },
    spot: { label: "Spot the gap", icon: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5" },
};
const MODE = { new: "New topic", angle: "Another angle", review: "Quick review" };
const Glyph = ({ d }: { d: string }) => (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round"><path d={d} /></svg>
);
const TICK = "m5 12.5 4.5 4.5L19 7.5";
const CROSS = "M6 6l12 12M18 6 6 18";

/** Full-screen cards, one under the next, with a bar per card like stories. The next card appears once this one is answered. */
function Feed({ round, book, onDone, onClose }: { round: Round; book: string; onDone: () => void; onClose: () => void }) {
    const [picks, setPicks] = useState<number[]>([]);
    const slides = useRef<(HTMLElement | null)[]>([]);
    const alternatives = round.topic.cards.filter((c) => c.kind === "explain" && c.angle);
    const more = (card: Card, i: number) => {
        const others = alternatives.filter((c) => c.id !== card.id);
        const previous = round.cards.slice(0, i).filter((c) => c.kind === "explain").length;
        return others[previous] ?? others[0];
    };
    const shown = round.cards.slice(0, picks.length + 1);
    const goTo = (i: number) => slides.current[i]?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    return (
        <div class="feed">
            <header class="feed-top">
                <div class="segments" aria-label={`${picks.length} of ${round.cards.length} cards answered`}>
                    {round.cards.map((c, i) => <i key={c.id} class={i < picks.length ? "done" : i === picks.length ? "here" : ""} />)}
                </div>
                <div class="row">
                    <IconButton name="close" label="Close" onClick={onClose} />
                    <span class="mode">{MODE[round.mode]}</span>
                </div>
            </header>
            {shown.map((card, i) => (
                <section class="slide" key={card.id} ref={(el) => { slides.current[i] = el; }}>
                    <FeedCard card={card} extra={more(card, i)} book={book} topic={round.topic} pick={picks[i]} onPick={(p) => {
                        if (picks[i] !== undefined) return;
                        setPicks([...picks, p]);
                    }} />
                    {picks[i] !== undefined && (i + 1 < round.cards.length
                        ? <button class="next-card" onClick={() => goTo(i + 1)}>Next card<span class="up"><Icon name="next" /></span></button>
                        : <button class="main go" onClick={onDone}>Question time<Icon name="next" /></button>)}
                </section>
            ))}
        </div>
    );
}

function FeedCard({ card, extra, book, topic, pick, onPick }: { card: Card; extra?: Card; book: string; topic: Round["topic"]; pick: number | undefined; onPick: (i: number) => void }) {
    const [source, setSource] = useState(false);
    const graded = card.kind !== "explain";
    const done = pick !== undefined;
    const right = pick === card.answer;
    const kind = KIND[card.kind];
    const image = cardImage(card);
    return (
        <article class={`feed-card kind-${card.kind}`}>
            <div class="row">
                <span class="kind"><span class="glyph"><Glyph d={kind.icon} /></span>{kind.label}</span>
                {card.page !== undefined && (
                    <button class="source" aria-label={`Source: page ${card.page}`} onClick={() => setSource(!source)}>
                        {source ? `${book} · ${topic.unit.replace(/^Study Unit (\d+):.*$/, "Unit $1")} · page ${card.page}` : `p. ${card.page}`}
                    </button>
                )}
            </div>
            <span class="topic-line">{topic.topic}</span>
            <h1>{card.prompt}</h1>
            {image !== undefined && <img class="card-pic" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(image)}`} alt={card.id.endsWith("#blank") ? "Drawing with one word missing" : ""} />}
            {!graded && <LessonLab topic={topic} card={card} />}
            <div class="grow" />
            <div class={card.choices.length === 2 ? "pair" : "options"}>
                {card.choices.map((text, i) => {
                    const mark = !done || !graded ? "" : i === card.answer ? "right" : i === pick ? "wrong" : "dim";
                    return (
                        <button class={`choice ${mark}`} key={i} aria-pressed={pick === i} disabled={done} onClick={() => onPick(i)}>
                            <span>{text}</span>
                            {mark === "right" && <Glyph d={TICK} />}
                            {mark === "wrong" && <Glyph d={CROSS} />}
                        </button>
                    );
                })}
            </div>
            {done && (
                <div class={`reveal ${!graded ? "" : right ? "good" : "bad"}`}>
                    {graded && <b class="verdict"><Glyph d={right ? TICK : CROSS} />{right ? "Correct" : "Not quite"}</b>}
                    <p>{card.why}</p>
                    {!graded && pick === 1 && extra && (
                        <div class="more-idea"><b>More on this topic{extra.page ? ` · p. ${extra.page}` : ""}</b><p>{extra.prompt}</p><p>{extra.why}</p></div>
                    )}
                </div>
            )}
        </article>
    );
}

/** The one exam question that decides the next round. */
function Check({ bank, round, subject, onRecord, onAnswer, onNext, explore }: {
    subject: Subject; onRecord: (s: SignalInput) => void; explore: (activity: Activity) => void;
    bank: Bank; round: Round; onAnswer: (round: Round, right: boolean, sure: boolean) => Study; onNext: (after: Study) => void;
}) {
    const [chosen, setChosen] = useState<number | null>(null);
    const [sure, setSure] = useState<boolean | null>(null);
    const [after, setAfter] = useState<Study | null>(null);
    const q = round.question!;
    const right = chosen === q.answer;
    const now = Date.now();
    const progress = after && conceptProgress(after, round.topic, now,
        bank.questions.filter((other) => other.unit === q.unit && other.topic === q.topic).map((other) => other.id));
    return (
        <main class="page">
            <div class="stack check-head" style={{ gap: "10px" }}><span class="mode">One question</span><span class="topic-line">{round.topic.topic}</span></div>
            <section class="card question">
                <h1>{q.text}</h1>
                <div class="options">
                    {q.options.map((text, i) => {
                        const mark = after === null ? "" : i === q.answer ? "right" : i === chosen ? "wrong" : "";
                        return (
                            <button class={`option ${mark}`} key={i} aria-pressed={chosen === i} disabled={after !== null} onClick={() => setChosen(i)}>
                                <span>{letter(i)}</span><span>{text}</span>
                            </button>
                        );
                    })}
                </div>
            </section>
            {after === null
                ? <div class="foot">
                    <span class="muted">How confident are you?</span>
                    <div class="pair">
                        <button class="plain sure" aria-pressed={sure === true} onClick={() => setSure(true)}>Sure</button>
                        <button class="plain unsure" aria-pressed={sure === false} onClick={() => setSure(false)}>Unsure</button>
                    </div>
                    <button class="main" disabled={chosen === null || sure === null} onClick={() => sure !== null && setAfter(onAnswer(round, right, sure))}>Check</button>
                </div>
                : <>
                    <p class={`note centred ${right ? "good" : "bad"}`}>
                        <b>{right ? (sure ? "Right!" : "Right, but you weren't sure.") : `Not this time. You chose ${letter(chosen!)}.`}</b>
                        {!right && ` The answer is ${letter(q.answer)}: ${q.options[q.answer]}`}
                    </p>
                    <section class="card"><p class="explain">{q.explanation}</p></section>
                    {progress && <section class="card check-evidence">
                        <span class="topic-line">Concept · {progress.mastery}</span>
                        <p>{progress.reason}</p>
                        <NextReview progress={progress} now={now} />
                    </section>}
                    {(!right || !sure) && <CaseLab question={q} chosen={chosen!} sure={sure!}
                        topic={round.topic} subject={subject} onRecord={onRecord} />}
                    <Coach question={q} chosen={chosen!} sure={sure!} study={after} onRecord={onRecord} />
                    <Tutor question={q} chosen={chosen!} sure={sure!} study={after} />
                    <div class="pair check-actions">
                        <button class="plain" onClick={() => explore("graph")}>See topic links</button>
                        <button class="plain" onClick={() => explore("plan")}>View my plan</button>
                    </div>
                    <div class="foot"><button class="main" onClick={() => onNext(after)}>Back to the map</button></div>
                </>}
        </main>
    );
}

function Done({ study, onMore, onHome }: { study: Study; onMore: () => void; onHome: () => void }) {
    const now = Date.now();
    const today = study.results.filter((r) => dayOf(r.at) === dayOf(now));
    const right = today.filter((r) => r.right).length;
    return (
        <main class="page">
            <section class="hero result done-hero">
                <Bloom total={Math.max(today.length, DAILY_GOAL)} marks={today.map((r) => r.right)} />
                <span class="muted">Today's goal</span>
                <span class="huge">Done</span>
                <span class="muted">Short and often beats long and rare.</span>
            </section>
            <div class="tiles">
                <div><b>{today.length}</b>rounds</div>
                <div><b>{right}<small> / {today.length}</small></b>right</div>
                <div><b>{streak(study, now)}</b>day streak</div>
            </div>
            <div class="grow" />
            <button class="main" onClick={onHome}>Home</button>
            <button class="plain" onClick={onMore}>One more round</button>
        </main>
    );
}

const FLAME = "M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.6 1 2.6 2 3 0-3 .5-5.5.5-8z";

/** Today's rounds as five arcs around the count. */
function GoalRing({ done }: { done: number }) {
    const r = 34;
    const arc = (2 * Math.PI * r) / DAILY_GOAL;
    return (
        <div class="ring">
            <svg viewBox="0 0 80 80" aria-hidden="true">
                {Array.from({ length: DAILY_GOAL }, (_, i) => (
                    <circle key={i} cx="40" cy="40" r={r} fill="none" stroke-width="7" stroke-linecap="round"
                        class={i < done ? "on" : ""} stroke-dasharray={`${arc - 7} ${2 * Math.PI * r}`}
                        transform={`rotate(${-90 + (i * 360) / DAILY_GOAL + 6} 40 40)`} />
                ))}
            </svg>
            <span><b>{done}</b><small>/{DAILY_GOAL}</small></span>
        </div>
    );
}

const EXAM_NAME = { boss: "Boss", tower: "World tower", castle: "Final castle", stage: "Stage" };

/** A boss, tower or castle: mixed exam questions one at a time, each marked straight away with its explanation. */
function Exam({ node, questions, onClose, onFinish }: {
    node: MapNode; questions: Question[]; onClose: () => void; onFinish: (r: ExamResult) => void;
}) {
    const [index, setIndex] = useState(0);
    const [chosen, setChosen] = useState<number | null>(null);
    const [checked, setChecked] = useState(false);
    const [answers, setAnswers] = useState<ExamResult["answers"]>([]);
    const q = questions[index];
    const right = chosen === q.answer;
    const last = index === questions.length - 1;
    const check = () => {
        setChecked(true);
        setAnswers([...answers, { id: q.id, topic: q.topic, unit: q.unit, right }]);
    };
    const next = () => {
        if (last) return onFinish({ id: node.id, at: Date.now(), answers, eventId: newEventId() });
        setIndex(index + 1);
        setChosen(null);
        setChecked(false);
        scrollTo(0, 0);
    };
    return (
        <main class="page">
            <header class="exam-top">
                <IconButton name="close" label="Leave" onClick={onClose} />
                <span class="mode">{EXAM_NAME[node.kind]} · {index + 1} of {questions.length}</span>
                <span class="muted">{`${answers.filter((a) => a.right).length} right`}</span>
            </header>
            <div class="segments exam-bar">{questions.map((x, i) => <i key={x.id} class={i < answers.length ? (answers[i].right ? "done" : "miss") : i === index ? "here" : ""} />)}</div>
            <div class="stack check-head" style={{ gap: "10px" }}><span class="topic-line">{q.topic}</span></div>
            <section class="card question">
                <h1>{q.text}</h1>
                <div class="options">
                    {q.options.map((text, i) => {
                        const mark = !checked ? "" : i === q.answer ? "right" : i === chosen ? "wrong" : "";
                        return (
                            <button class={`option ${mark}`} key={i} aria-pressed={chosen === i} disabled={checked} onClick={() => setChosen(i)}>
                                <span>{letter(i)}</span><span>{text}</span>
                            </button>
                        );
                    })}
                </div>
            </section>
            {!checked
                ? <div class="foot"><button class="main" disabled={chosen === null} onClick={check}>Check</button></div>
                : <>
                    <p class={`note centred ${right ? "good" : "bad"}`}><b>{right ? "Right!" : `Not this time. The answer is ${letter(q.answer)}.`}</b></p>
                    <section class="card"><p class="explain">{q.explanation}</p></section>
                    <div class="foot"><button class="main" onClick={next}>{last ? "See the result" : "Next question"}</button></div>
                </>}
        </main>
    );
}

/** The result of a boss, tower or castle: passed or not, the score, and the topics to play again. */
function ExamDone({ bank, node, result, onMap, onAgain }: { bank: Bank; node: MapNode; result: ExamResult; onMap: () => void; onAgain: () => void }) {
    const right = result.answers.filter((a) => a.right).length;
    const passed = examPasses(result);
    const need = Math.ceil(examRule(node, bank).pass * result.answers.length - 1e-9);
    const missed = missedTopics(result);
    return (
        <main class="page">
            <section class="hero result done-hero">
                <Bloom total={result.answers.length} marks={result.answers.map((a) => a.right)} />
                <span class="muted">{EXAM_NAME[node.kind]}{node.unit !== null ? ` · ${shortUnit(node.unit)}` : ` · ${node.worldName}`}</span>
                <span class="huge">{passed ? "Passed" : "Not yet"}</span>
                <span class="muted">{right} of {result.answers.length} right. {need} needed to pass.</span>
                {node.kind === "castle" && <span class="muted">Practice goal only. This result does not predict an official exam score.</span>}
            </section>
            {missed.length > 0 && (
                <section class="card list">
                    <b>{passed ? "Worth another look" : "Play these stages again"}</b>
                    {missed.map((t) => <div class="topic-row" key={t}><span class="dot low" /><span>{t}</span></div>)}
                </section>
            )}
            <div class="grow" />
            <button class="main" onClick={onMap}>{passed ? "Continue on the map" : "Back to the map"}</button>
            {!passed && <button class="plain" onClick={onAgain}>Try again</button>}
        </main>
    );
}
