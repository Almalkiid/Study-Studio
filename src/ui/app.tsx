import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { buildMap, examPasses, examRule, finishExam, type MapNode, missedTopics, pickExam, skipTest, statusOf, unitTest, unitTestKind } from "../core/map";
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
import { answeredToday, caseStop, fixRounds, quickRound, REST, stillOpen, studyDays } from "../core/habits";
import { BookBuilder } from "./books";
import type { SignalInput } from "../core/signals";
import { Coach } from "./coach";
import { AuditPreview, CaseLab, Run as CaseRun } from "./cases";
import { Cheer, Guide } from "./guide";
import { settings, SettingsCard } from "./settings";
import { chime } from "./sounds";
import { cardText, questionText, Speak, speak, stopSpeech } from "./speech";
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
import { Land, Trail } from "./trail";

const letter = (i: number) => "ABCDEFGH"[i];

export function mount(root: Element) {
    render(<App />, root);
}

/** One answer of this run. Kept here because answers from another device can arrive in the record at any time. */
interface Answer { right: boolean; sure: boolean }

/** A missed question and what was chosen, listed after a test that marks nothing on the way */
interface Miss { question: Question; chosen: number }

type Screen =
    | { name: "map" }
    | { name: "lab" }
    | { name: "workspace"; active: Activity; focus?: Round["topic"]; back?: Screen }
    | { name: "feed"; round: Round }
    | { name: "check"; rounds: Round[]; index: number; answers: Answer[] }
    | { name: "again"; questions: Question[]; finish: Screen }
    | { name: "step"; rounds: Round[]; answers: Answer[] }
    | { name: "case"; stop: NonNullable<ReturnType<typeof caseStop>> }
    | { name: "exam"; node: MapNode; questions: Question[] }
    | { name: "exam-done"; node: MapNode; result: ExamResult; missed: Miss[] }
    | { name: "done" };

/** The button that was pressed is gone, so the keyboard and screen reader start at the new heading. */
function focusHeading() {
    const heading = document.querySelector<HTMLElement>("main h1, main h2, main .huge");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
}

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
    useEffect(() => {
        scrollTo(0, 0);
        if (["check", "again", "step", "case", "exam-done", "done"].includes(screen.name)) focusHeading();
    }, [screen]);
    const { bank, study, pack, readFailed } = data;
    const play = (node: MapNode) => {
        if (bank === null) return;
        if (node.kind === "stage") setScreen({ name: "feed", round: stageRound(node.topic!, bank, study, Date.now()) });
        else {
            const questions = pickExam(bank, node, study);
            if (questions.length) setScreen({ name: "exam", node, questions });
        }
    };
    const currentStop = () => {
        if (bank === null || pack === null) return;
        const nodes = buildMap(bank, pack, subject === "personal");
        const status = statusOf(nodes, study, Date.now());
        return nodes.find((n) => status.get(n.id)?.current);
    };
    const playCurrent = () => {
        const node = currentStop();
        if (node === undefined) setScreen({ name: "map" });
        else play(node);
    };
    const ask = (rounds: Round[]) => setScreen({ name: "check", rounds, index: 0, answers: [] });
    const playRound = (round: Round) => round.cards.length > 0 ? setScreen({ name: "feed", round }) : ask([round]);
    /** The next question, then any missed ones again, then the finish. The day's goal has its own screen, once. */
    const afterCheck = (after: Study, at: Extract<Screen, { name: "check" }>, answer: Answer): Screen => {
        const answers = [...at.answers, answer];
        if (at.index + 1 < at.rounds.length) return { ...at, index: at.index + 1, answers };
        const missed = at.rounds.filter((_, i) => !answers[i].right).map((r) => r.question!);
        const today = roundsToday(after, Date.now());
        const finish: Screen = today >= DAILY_GOAL && today - at.rounds.length < DAILY_GOAL ? { name: "done" } : { name: "step", rounds: at.rounds, answers };
        return missed.length > 0 ? { name: "again", questions: missed, finish } : finish;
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
        const { back } = screen;
        return <Workspace active={screen.active} focus={screen.focus} onOpen={(active) => setScreen({ name: "workspace", active, back })}
            onBack={() => setScreen(back ?? { name: "map" })} backLabel={back ? "Back to your lesson" : "Back to subject"}
            subject={subject} bank={bank} pack={pack} study={study} onRecord={onRecord}
            onPlay={(unit, topic) => {
                const node = buildMap(bank, pack, subject === "personal").find((n) =>
                    n.kind === "stage" && n.playable && n.unit === unit && n.topicName === topic);
                if (node) play(node);
            }} />;
    }
    if (screen.name === "lab" && isBuiltIn(subject)) return <Lab subject={subject} onClose={toMap} />;
    if (screen.name === "feed") return <Feed round={screen.round} book={pack?.source ?? "Book"} onDone={() => ask([screen.round])} onClose={toMap} />;
    if (screen.name === "check") {
        const { rounds, index } = screen;
        return <Check key={index} bank={bank!} subject={subject} onRecord={onRecord} round={rounds[index]} onAnswer={finish}
            label={rounds.length > 1 ? `Fix past mistakes · ${index + 1} of ${rounds.length}` : "One question"} last={index + 1 === rounds.length}
            explore={(active, after, answer) => setScreen({ name: "workspace", active, focus: rounds[index].topic, back: afterCheck(after, screen, answer) })}
            onHome={toMap} onNext={(after, answer) => setScreen(afterCheck(after, screen, answer))} />;
    }
    if (screen.name === "again") return <Again questions={screen.questions} onDone={() => setScreen(screen.finish)} />;
    if (screen.name === "step") return <StepDone rounds={screen.rounds} answers={screen.answers} study={study} bank={bank!} next={currentStop()} onMore={playCurrent} onHome={toMap} />;
    if (screen.name === "case") {
        const { topic, item } = screen.stop;
        return <main class="page">
            <header class="exam-top"><IconButton name="close" label="Close" onClick={toMap} /><span class="mode">Case</span><span class="muted">2 decisions</span></header>
            <section class="card"><CaseRun item={item} topic={topic} onRecord={onRecord} /></section>
            <button class="main" onClick={toMap}>Back to the map</button>
        </main>;
    }
    if (screen.name === "exam") {
        return <Exam node={screen.node} questions={screen.questions} onClose={toMap} onFinish={(result, picks) => {
            keep(finishExam(study, result));
            const missed = screen.questions.flatMap((question, i) => picks[i] === question.answer ? [] : [{ question, chosen: picks[i] }]);
            const finish: Screen = { name: "exam-done", node: screen.node, result, missed };
            // A unit review ends once each missed question has been seen again. Longer sets and the two tests go straight to the result.
            setScreen(screen.node.kind === "boss" && !unitTestKind(screen.node.id) && missed.length > 0
                ? { name: "again", questions: missed.map((m) => m.question), finish } : finish);
        }} />;
    }
    if (screen.name === "exam-done") return <ExamDone bank={bank!} node={screen.node} result={screen.result} missed={screen.missed} onMap={toMap} onAgain={() => play(screen.node)} />;
    if (screen.name === "done") return <Done study={study} onMore={playCurrent} onHome={toMap} />;
    return <Home onOpen={onOpen} onImport={onImport} bank={bank} study={study} pack={pack} readFailed={readFailed} onPlay={play} onRound={playRound}
        onFix={(rounds) => ask(rounds)} onCase={(stop) => setScreen({ name: "case", stop })}
        subject={subject} onExit={onExit} onMerge={onMerge} onArchive={onArchive} onLab={() => setScreen({ name: "lab" })}
        onBank={(b) => update({ bank: b, study: resolveUnits(study, b) })}
        onPack={(p) => update({ pack: p })} />;
}

/** The optional ways to play, beside the path itself */
interface Extras {
    onRound: (r: Round) => void;
    onFix: (rounds: Round[]) => void;
    onCase: (stop: NonNullable<ReturnType<typeof caseStop>>) => void;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Days studied, rest days in hand, and the way back after a longer break. */
function Habit({ study, now }: { study: Study; now: number }) {
    const { days, rests, earnBack } = studyDays(study, now);
    return <>
        <span class="habit"><span class="streak"><Glyph d={CALENDAR} />{plural(days, "study day")}</span>
            <span class="rests" title={`A missed day uses a rest day. ${REST.every} study days earn one back.`}><Glyph d={MOON} />{plural(rests, "rest day")} left</span></span>
        {earnBack && <span class="earn-back">Your {earnBack.days} days are waiting. Answer {plural(earnBack.left, earnBack.left < REST.answers ? "more question" : "question")} today to bring them back.</span>}
    </>;
}

function Home({ bank, study, pack, readFailed, onPlay, onBank, onPack, subject, onExit, onLab, onMerge, onArchive, onOpen, onImport, onRound, onFix, onCase }: Actions & Extras & {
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
                    <IconButton name="settings" label="Settings" onClick={() => {
                        const card = document.querySelector<HTMLDetailsElement>("#settings");
                        if (card) { card.open = true; card.scrollIntoView(); card.querySelector("summary")?.focus(); }
                    }} />
                </div>
            </header>
            <h1>{pack?.subject ?? bank?.name ?? "CIA Part 2"}</h1>
            <section class="hero home-hero">
                <div class="row" style={{ alignItems: "center" }}>
                    <GoalRing done={today} />
                    <div class="stack" style={{ flex: 1, gap: "6px" }}>
                        <span class="big">{today >= DAILY_GOAL ? "Goal reached" : today === 0 ? "Ready when you are" : `${DAILY_GOAL - today} to go`}</span>
                        <span class="muted">Aim for {DAILY_GOAL} questions today. Reviews and fixes count too.</span>
                    </div>
                </div>
                <Habit study={study} now={now} />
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
            ) : <SagaMap subject={subject} bank={bank} study={study} pack={pack} onPlay={onPlay} onRound={onRound} onFix={onFix} onCase={onCase} />}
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
            <SettingsCard />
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

const TOWER = "M6 21V9h12v12M4 9h16M7 9V5h2v2h2V5h2v2h2V5h2v4M10 21v-4a2 2 0 0 1 4 0v4";
const CROWN = "M3 8l4 4 5-7 5 7 4-4-2 11H5zM5 21h14";
const STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z";
const REPEAT = "M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5";
const SHIFT = [0, 1, 2, 1, 0, -1, -2, -1];
const WORLD_LAND = ["Forest", "Coast", "Highlands"];
const GOLD_NAME = { won: "Gold", ready: "Passed, gold test ready", later: "Passed" };
const GOLD_TEXT = {
    won: "This one is gold: you still knew it on a later day.",
    ready: "Does it still stick? 5 questions, no hints until the end. 4 right turns this unit gold.",
    later: "Passed. The gold test opens tomorrow, to see what stays with you.",
};
const shortUnit = (unit: string) => unit.replace(/^Study Unit (\d+): /, "Unit $1 · ");

/** The path: worlds (sections), areas (units) with their stages (topics) and a boss, a tower per world, the castle last. */
function SagaMap({ subject, bank, study, pack, onPlay, onRound, onFix, onCase }: Extras & { subject: Subject; bank: Bank; study: Study; pack: Pack; onPlay: (n: MapNode) => void }) {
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
    const fixes = fixRounds(pack, bank, study, now);
    const quick = !answeredToday(study, now) && quickRound(nodes, status, bank, study, now);
    // The map scrolls in its own window: it opens at the stop reached, and "Find on map" brings it back there
    const saga = useRef<HTMLDivElement>(null);
    const centre = (smooth: boolean) => {
        const box = saga.current, node = box?.querySelector<HTMLElement>(".node.current");
        if (!box || !node) return;
        const b = box.getBoundingClientRect(), n = node.getBoundingClientRect();
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        box.scrollBy({ top: n.top - b.top - (box.clientHeight - n.height) / 2, behavior: smooth && !still ? "smooth" : "auto" });
    };
    useEffect(() => centre(false), [current?.id]);
    const showOnMap = () => { saga.current?.scrollIntoView({ block: "nearest" }); centre(true); };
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
                {quick && <button class="quick" onClick={() => onRound(quick)}>
                    <Guide size={52} /><span class="stack"><b>Start with just one minute</b>
                        <span class="muted">{quick.cards.length > 0 ? "Two cards and a question" : "One question on something you’ve met"}</span></span><Icon name="next" />
                </button>}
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
        <div class="saga" ref={saga} onClick={(e) => { if (!(e.target as Element).closest(".stop")) setOpen(null); }}>
            {!current && <p class="note centred">{nodes.some((n) => n.playable)
                ? "All available stops cleared. You can replay any passed stage." : "This pack has no topics matching your question file."}</p>}
            {worlds.map((w) => {
                const own = nodes.filter((n) => n.world === w);
                const passed = own.filter((n) => n.playable && status.get(n.id)!.passed).length;
                const stars = own.reduce((sum, n) => sum + status.get(n.id)!.stars, 0);
                let lastUnit: string | null = null;
                return (
                    <section class={`world world-${w % 3}`} key={w}>
                        <Land />
                        <header class="world-banner">
                            <span class="glyph" aria-hidden="true"><Scenery world={w} index={0} /></span>
                            <div class="stack" style={{ gap: "2px", flex: 1 }}>
                                <span class="topic-line">World {w + 1} · {WORLD_LAND[w % 3]}</span>
                                <b>{own[0].worldName}</b>
                            </div>
                            <span class="world-count">{passed}/{own.length}<small><Glyph d={STAR} />{stars}</small></span>
                        </header>
                        <div class="path">
                            <Trail last={w === worlds.at(-1)} />
                            {own.map((n, i) => {
                                const st = status.get(n.id)!;
                                const area = n.unit !== null && n.unit !== lastUnit;
                                if (n.unit !== null) lastUnit = n.unit;
                                const state = !n.playable ? "soon" : st.current ? "current" : st.passed ? (st.gold && st.gold !== "won" ? "cleared" : "passed") : st.unlocked ? "open" : "locked";
                                const skip = area && skipTest(nodes, status, study, n.unit!, now);
                                const shift = SHIFT[i % SHIFT.length];
                                const side = shift > 0 || (shift === 0 && i % 16 < 8) ? "left" : "right";
                                const title = n.kind === "boss" ? `Boss · ${shortUnit(n.unit!).split(" · ")[0]}` : n.kind === "tower" ? `World tower · ${n.worldName}`
                                    : n.kind === "castle" ? "Final castle · Practice set" : `Stage ${n.number} · ${n.topicName}`;
                                const review = st.due || st.progress?.mastery === "Needs review";
                                const icon = state === "locked" || state === "soon" ? (n.kind === "stage" ? STAR : n.kind === "castle" ? CROWN : TOWER)
                                    : n.kind === "castle" || st.gold === "won" ? CROWN : n.kind !== "stage" ? TOWER : review ? REPEAT : STAR;
                                return (
                                    <div key={n.id} class="stop-wrap">
                                        {skip && <button class="skip-unit" onClick={() => onPlay(skip)}>Know this unit? Take the skip test</button>}
                                        {area && <div class="area"><span>{shortUnit(n.unit!)}</span></div>}
                                        {n.kind === "castle" && <div class="area"><span>The final exam</span></div>}
                                        {n.kind === "boss" && <SideStops unit={n.unit!} open={open} setOpen={setOpen} onFix={onFix}
                                            fixes={fixes.get(n.unit!) ?? []} onCase={onCase}
                                            stop={caseStop(subject, nodes, status, study, n.unit!)} />}
                                        {(!st.current || shift === 0) && <div class={`scenery ${side}`} aria-hidden="true"><Scenery world={w} index={i} /></div>}
                                        {i % 3 === 0 && !st.current && !(i > 0 && status.get(own[i - 1].id)!.current) && <div class={`scenery small ${side}`} aria-hidden="true"><Scenery world={w} index={i + 3} /></div>}
                                        <div class={`stop${open === n.id ? " opened" : ""}${i >= own.length - 2 ? " top" : ""}`} style={{ transform: `translateX(${shift * 48}px)`, "--shift": `${shift * 48}px` }}>
                                            {st.current && open !== n.id && <span class="start-bubble">{review ? "Review" : n.kind === "stage" ? "Start" : "Take it"}</span>}
                                            {st.current && open !== n.id && <span class={`buddy ${shift < 0 || (shift === 0 && side === "left") ? "right" : "left"}`}><Guide size={88} /></span>}
                                            {st.gold === "ready" && open !== n.id && <span class="start-bubble">Gold test</span>}
                                            <button class={`node ${n.kind} ${state}${review ? " due" : ""}`} aria-label={review ? `${title} · ${reason(n)}` : st.gold ? `${title} · ${GOLD_NAME[st.gold]}` : title} aria-expanded={open === n.id}
                                                onClick={() => setOpen(open === n.id ? null : n.id)}>
                                                <span class="face"><Glyph d={icon} /></span>
                                            </button>
                                            {st.gold && <span class="stop-name">{st.gold === "won" ? "Gold" : "Passed"}</span>}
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
                                                                : n.kind === "stage" ? (review ? reason(n) : st.skipped ? "Skipped with a test. Play it any time." : st.passed ? `Passed with ${st.stars} of 3 stars. Play it again any time.` : "Guess, learn, then one question.")
                                                                    : st.gold ? GOLD_TEXT[st.gold] : n.kind === "boss" ? "5 mixed questions from this unit. 4 right to pass."
                                                                        : n.kind === "tower" ? "Mixed questions from the whole world. 80% to pass."
                                                                            : "100 practice questions. The in-app goal is 75%."}
                                                    </span>
                                                    {st.gold === "ready" && <button class="main" onClick={() => onPlay(unitTest("gold", n))}>Take the gold test</button>}
                                                    {state !== "soon" && state !== "locked" && (
                                                        <button class={st.gold === "ready" ? "again-link" : "main"} onClick={() => onPlay(n)}>{n.kind === "stage" ? (st.passed && !st.skipped ? "Practise again" : "Start") : st.gold === "ready" ? "Practise the boss again" : st.passed ? "Take it again" : "Take it"}</button>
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

/** Optional stops before a unit's boss: old mistakes that are ready, and a case. They never block the path. */
function SideStops({ unit, fixes, stop, open, setOpen, onFix, onCase }: Omit<Extras, "onRound"> & {
    unit: string; fixes: Round[]; stop: ReturnType<typeof caseStop>; open: string | null; setOpen: (id: string | null) => void;
}) {
    const stops = [
        ...(fixes.length > 0 ? [{ kind: "fix", icon: REPEAT, title: "Fix past mistakes", start: () => onFix(fixes),
            text: `${plural(fixes.length, "question")} you missed before today. Get each one right and sure on two days to clear it.` }] : []),
        ...(stop ? [{ kind: "case", icon: CASE, title: stop.done ? "Case · Done" : "Case", start: () => onCase(stop),
            text: `Two decisions on ${stop.topic.topic}. This never changes your grades.` }] : []),
    ];
    if (stops.length === 0) return null;
    return <div class="side-stops">{stops.map((s) => {
        const id = `${s.kind}:${unit}`;
        return <div class={`stop${open === id ? " opened" : ""}`} key={id} style={{ "--shift": s.kind === "fix" && stops.length === 2 ? "-60px" : stops.length === 2 ? "60px" : "0px" }}>
            <button class={`node ${s.kind}`} aria-label={`${s.title} · ${shortUnit(unit)}`} aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
                <span class="face"><Glyph d={s.icon} /></span>
            </button>
            <span class="stop-name">{s.title}</span>
            {open === id && <div class={`pop ${s.kind}`} role="dialog" aria-label={s.title}>
                <b>{s.title}</b><span class="muted">{s.text}</span>
                <button class="main" onClick={s.start}>{s.kind === "fix" ? "Fix them" : "Open case"}</button>
            </div>}
        </div>;
    })}</div>;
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
    // A missed card joins the end of the line, until it is right
    const [cards, setCards] = useState(round.cards);
    const slides = useRef<(HTMLElement | null)[]>([]);
    const alternatives = round.topic.cards.filter((c) => c.kind === "explain" && c.angle);
    const more = (card: Card, i: number) => {
        const others = alternatives.filter((c) => c.id !== card.id);
        const previous = cards.slice(0, i).filter((c) => c.kind === "explain").length;
        return others[previous] ?? others[0];
    };
    const shown = cards.slice(0, picks.length + 1);
    const goTo = (i: number) => slides.current[i]?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    return (
        <div class="feed">
            <header class="feed-top">
                <div class="segments" aria-label={`${picks.length} of ${cards.length} cards answered`}>
                    {cards.map((_, i) => <i key={i} class={i < picks.length ? "done" : i === picks.length ? "here" : ""} />)}
                </div>
                <div class="row">
                    <IconButton name="close" label="Close" onClick={onClose} />
                    <span class="mode">{MODE[round.mode]}</span>
                </div>
            </header>
            {shown.map((card, i) => (
                <section class="slide" key={i} ref={(el) => { slides.current[i] = el; }}>
                    <FeedCard card={card} again={i >= round.cards.length} extra={more(card, i)} book={book} topic={round.topic} pick={picks[i]} onPick={(p) => {
                        if (picks[i] !== undefined) return;
                        setPicks([...picks, p]);
                        if (card.kind !== "explain" && p !== card.answer) setCards([...cards, card]);
                    }} />
                    {picks[i] !== undefined && (i + 1 < cards.length
                        ? <button class="next-card" onClick={() => { stopSpeech(); goTo(i + 1); }}>Next card<span class="up"><Icon name="next" /></span></button>
                        : <button class="main go" onClick={onDone}>Question time<Icon name="next" /></button>)}
                </section>
            ))}
        </div>
    );
}

function FeedCard({ card, again, extra, book, topic, pick, onPick }: { card: Card; again: boolean; extra?: Card; book: string; topic: Round["topic"]; pick: number | undefined; onPick: (i: number) => void }) {
    const [source, setSource] = useState(false);
    const graded = card.kind !== "explain";
    const done = pick !== undefined;
    const right = pick === card.answer;
    const kind = KIND[card.kind];
    const image = cardImage(card);
    const spoken = cardText(card);
    const article = useRef<HTMLElement>(null);
    useEffect(() => {
        if (done || !settings.read) return;
        const seen = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { seen.disconnect(); speak(spoken); } }, { threshold: 0.6 });
        seen.observe(article.current!);
        return () => seen.disconnect();
    }, [done]);
    const choose = (i: number) => {
        stopSpeech();
        if (graded) chime(i === card.answer ? "right" : "wrong");
        onPick(i);
    };
    return (
        <article class={`feed-card kind-${card.kind}`} ref={article}>
            <div class="row">
                <Speak text={spoken} label="Read this card aloud" />
                <span class="kind"><span class="glyph"><Glyph d={again ? REPEAT : kind.icon} /></span>{again ? "One more look" : kind.label}</span>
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
                        <button class={`choice ${mark}`} key={i} aria-pressed={pick === i} disabled={done} onClick={() => choose(i)}>
                            <span>{text}</span>
                            {mark === "right" && <Glyph d={TICK} />}
                            {mark === "wrong" && <Glyph d={CROSS} />}
                        </button>
                    );
                })}
            </div>
            {done && (
                <div class={`reveal ${!graded ? "" : right ? "good" : "bad"}`}>
                    {graded && <b class="verdict"><Glyph d={right ? TICK : REPEAT} />{right ? "Correct" : "Not quite yet"}</b>}
                    <p>{card.why}</p>
                    <Speak text={card.why} label="Read the explanation aloud" />
                    {graded && !right && <span class="returns">You’ll see this again before you finish.</span>}
                    {!graded && pick === 1 && extra && (
                        <div class="more-idea"><b>More on this topic{extra.page ? ` · p. ${extra.page}` : ""}</b><p>{extra.prompt}</p><p>{extra.why}</p></div>
                    )}
                </div>
            )}
        </article>
    );
}

/** The one exam question that decides the next round. */
function Check({ bank, round, subject, label, last, onRecord, onAnswer, onNext, onHome, explore }: {
    label: string; last: boolean; onHome: () => void; subject: Subject; onRecord: (s: SignalInput) => void; explore: (activity: Activity, after: Study, answer: Answer) => void;
    bank: Bank; round: Round; onAnswer: (round: Round, right: boolean, sure: boolean) => Study; onNext: (after: Study, answer: Answer) => void;
}) {
    useEffect(() => { scrollTo(0, 0); }, []);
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
            <div class="row" style={{ justifyContent: "flex-start" }}><IconButton name="close" label="Close" onClick={onHome} />
                <div class="stack check-head" style={{ gap: "10px" }}><span class="mode">{label}</span><span class="topic-line">{round.topic.topic}</span></div></div>
            <section class="card question">
                <QuestionBody q={q} chosen={chosen} marked={after !== null} onPick={setChosen} />
            </section>
            {after === null
                ? <div class="foot">
                    <span class="muted">How confident are you?</span>
                    <div class="pair">
                        <button class="plain sure" aria-pressed={sure === true} onClick={() => setSure(true)}>Sure</button>
                        <button class="plain unsure" aria-pressed={sure === false} onClick={() => setSure(false)}>Unsure</button>
                    </div>
                    <button class="main" disabled={chosen === null || sure === null} onClick={() => {
                        if (sure === null) return;
                        stopSpeech();
                        chime(right ? "right" : "wrong");
                        setAfter(onAnswer(round, right, sure));
                    }}>Check</button>
                </div>
                : <>
                    <Verdict q={q} chosen={chosen!} right={right} text={right ? (sure ? "Right!" : "Right, and it’s fine to be unsure.") : "Not quite yet"}
                        after={right ? "" : "You’ll see this again before you finish."} />
                    <Explanation text={q.explanation} />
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
                        <button class="plain" onClick={() => explore("graph", after, { right, sure: sure! })}>See topic links</button>
                        <button class="plain" onClick={() => explore("plan", after, { right, sure: sure! })}>View my plan</button>
                    </div>
                    <div class="foot">
                        <button class="main" onClick={() => onNext(after, { right, sure: sure! })}>{last ? "Continue" : "Next question"}</button>
                        <button class="link" onClick={onHome}>Back to the map</button>
                    </div>
                </>}
        </main>
    );
}

/** The question and its options. A tick or cross goes with each colour. */
function QuestionBody({ q, chosen, marked, onPick }: { q: Question; chosen: number | null; marked: boolean; onPick: (i: number) => void }) {
    return <>
        <div class="row"><span class="topic-line">Question</span><Speak text={questionText(q)} label="Read the question aloud" /></div>
        <h1>{q.text}</h1>
        <div class="options">
            {q.options.map((text, i) => {
                const mark = !marked ? "" : i === q.answer ? "right" : i === chosen ? "wrong" : "";
                return (
                    <button class={`option ${mark}`} key={i} aria-pressed={chosen === i} disabled={marked} onClick={() => { stopSpeech(); onPick(i); }}>
                        <span>{letter(i)}</span><span class="grow">{text}</span>{mark && <Glyph d={mark === "right" ? TICK : CROSS} />}
                    </button>
                );
            })}
        </div>
    </>;
}

const Explanation = ({ text }: { text: string }) => (
    <section class="card explanation"><div class="row"><span class="topic-line">Why</span><Speak text={text} label="Read the explanation aloud" /></div>
        <p class="explain">{text}</p></section>
);

/** What happened, in kind words. After a miss, both answers side by side. */
function Verdict({ q, chosen, right, text, after }: { q: Question; chosen: number; right: boolean; text: string; after: string }) {
    return <section class={`verdict-card ${right ? "good" : "try"}`} role="status">
        <Guide mood={right ? "happy" : "think"} size={60} />
        <div class="stack"><b>{text}</b>
            {!right && <><span><small>Your answer</small>{letter(chosen)}. {q.options[chosen]}</span>
                <span><small>Best answer</small>{letter(q.answer)}. {q.options[q.answer]}</span></>}
            {after && <span class="returns">{after}</span>}
        </div>
    </section>;
}

/** Missed questions once more, each until it is right. Practice only: the first answer is the one on record. */
function Again({ questions, onDone }: { questions: Question[]; onDone: () => void }) {
    const [line, setLine] = useState(questions);
    const [index, setIndex] = useState(0);
    const [chosen, setChosen] = useState<number | null>(null);
    const q = line[index];
    const right = chosen === q.answer;
    useEffect(focusHeading, [index]);
    const pick = (i: number) => {
        chime(i === q.answer ? "right" : "wrong");
        setChosen(i);
        if (i !== q.answer) setLine([...line, q]);
    };
    const next = () => {
        if (index + 1 === line.length) return onDone();
        setIndex(index + 1);
        setChosen(null);
        scrollTo(0, 0);
    };
    return (
        <main class="page">
            <div class="stack check-head" style={{ gap: "10px" }}>
                <span class="mode">One more look · {index + 1} of {line.length}</span>
                <span class="muted">Just practice. Your first answer is already saved.</span>
            </div>
            <section class="card question">
                <QuestionBody q={q} chosen={chosen} marked={chosen !== null} onPick={pick} />
            </section>
            {chosen !== null && <>
                <Verdict q={q} chosen={chosen} right={right} text={right ? "You’ve got it now" : "Not quite yet"} after={right ? "" : "It comes back once more."} />
                <Explanation text={q.explanation} />
            </>}
            <div class="foot">
                {chosen !== null && <button class="main" onClick={next}>{index + 1 === line.length ? "Continue" : "Next question"}</button>}
                <button class="link" onClick={onDone}>Skip for now</button>
            </div>
        </main>
    );
}

/** The end of a lesson or a fix: what was learned, what comes back and what is next. */
function StepDone({ rounds, answers, study, bank, next, onMore, onHome }: {
    rounds: Round[]; answers: Answer[]; study: Study; bank: Bank; next: MapNode | undefined; onMore: () => void; onHome: () => void;
}) {
    const now = Date.now();
    const right = answers.filter((a) => a.right).length;
    const fixing = rounds.length > 1;
    const { topic } = rounds[0];
    const progress = conceptProgress(study, topic, now, bank.questions.filter((q) => q.unit === topic.unit && q.topic === topic.topic).map((q) => q.id));
    const back = [progress.dueAt, progress.independentAt].filter((at) => at !== null);
    const days = back.length > 0 ? Math.max(0, dayOf(Math.min(...back)) - dayOf(now)) : 0;
    const when = days === 0 ? "Ready when you are" : days === 1 ? "Tomorrow" : `In ${days} days`;
    const passed = answers.every((a) => a.right && a.sure);
    const left = fixing ? stillOpen(study, rounds.map((r) => r.question!.id)) : 0;
    return (
        <main class="page step-page">
            <section class="step-hero"><Guide mood={passed ? "happy" : "smile"} size={132} />
                <h1>{passed ? "You climbed one step" : "Good work staying with it"}</h1>
                <Habit study={study} now={now} />
            </section>
            <section class="card list step-list">
                <div class="row"><span class="dot good" /><span class="stack grow"><span class="muted">{passed ? "Learned" : "Practised"}</span>
                    <b>{fixing ? `${right} of ${answers.length} right first time` : topic.topic}</b></span></div>
                <div class="row"><span class="dot low" /><span class="stack grow"><span class="muted">Coming back</span>
                    <b>{!fixing ? when : left === 0 ? "None. All cleared" : `${plural(left, "question")}, on another day`}</b></span></div>
                {next && <div class="row"><span class="dot ok" /><span class="stack grow"><span class="muted">Next</span>
                    <b>{next.topicName ?? `${EXAM_NAME[next.kind]}${next.unit ? ` · ${shortUnit(next.unit)}` : ""}`}</b></span></div>}
            </section>
            <div class="grow" />
            {next && <button class="main" onClick={onMore}>Keep climbing</button>}
            <button class={next ? "plain" : "main"} onClick={onHome}>Stop here for today</button>
        </main>
    );
}

function Done({ study, onMore, onHome }: { study: Study; onMore: () => void; onHome: () => void }) {
    const now = Date.now();
    const today = study.results.filter((r) => dayOf(r.at) === dayOf(now));
    const right = today.filter((r) => r.right).length;
    return (
        <main class="page">
            <Cheer />
            <section class="hero result done-hero">
                <Bloom total={Math.max(today.length, DAILY_GOAL)} marks={today.map((r) => r.right)} />
                <span class="muted">Today's goal</span>
                <span class="huge">Done</span>
                <span class="muted">Short and often beats long and rare.</span>
                <Habit study={study} now={now} />
            </section>
            <div class="tiles">
                <div><b>{today.length}</b>questions</div>
                <div><b>{right}<small> / {today.length}</small></b>right</div>
                <div><b>{studyDays(study, now).days}</b>study days</div>
            </div>
            <div class="grow" />
            <button class="main" onClick={onHome}>Home</button>
            <button class="plain" onClick={onMore}>One more round</button>
        </main>
    );
}

const CALENDAR = "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4";
const MOON = "M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z";
const CASE = "M4 8h16v12H4zM9 8V5h6v3M4 13h16M12 12v2";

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

const TEST_NAME = { skip: "Skip test", gold: "Gold test" };
const examName = (node: MapNode) => { const test = unitTestKind(node.id); return test ? TEST_NAME[test] : EXAM_NAME[node.kind]; };
const EXAM_NAME = { boss: "Boss", tower: "World tower", castle: "Final castle", stage: "Stage" };

/** A boss, tower or castle: mixed exam questions one at a time, each marked straight away with its explanation.
 * The skip and gold tests mark nothing until the end. */
function Exam({ node, questions, onClose, onFinish }: {
    node: MapNode; questions: Question[]; onClose: () => void; onFinish: (r: ExamResult, picks: number[]) => void;
}) {
    const [index, setIndex] = useState(0);
    const [chosen, setChosen] = useState<number | null>(null);
    const [checked, setChecked] = useState(false);
    const [answers, setAnswers] = useState<ExamResult["answers"]>([]);
    const [picks, setPicks] = useState<number[]>([]);
    const test = unitTestKind(node.id);
    const q = questions[index];
    const right = chosen === q.answer;
    useEffect(focusHeading, [index]);
    const last = index === questions.length - 1;
    const answered = () => [...answers, { id: q.id, topic: q.topic, unit: q.unit, right }];
    const check = () => {
        stopSpeech();
        chime(right ? "right" : "wrong");
        setChecked(true);
        setAnswers(answered());
        setPicks([...picks, chosen!]);
    };
    const next = () => {
        const all = test ? answered() : answers;
        const chose = test ? [...picks, chosen!] : picks;
        if (last) return onFinish({ id: node.id, at: Date.now(), answers: all, eventId: newEventId() }, chose);
        setAnswers(all);
        setPicks(chose);
        setIndex(index + 1);
        setChosen(null);
        setChecked(false);
        scrollTo(0, 0);
    };
    return (
        <main class="page">
            <header class="exam-top">
                <IconButton name="close" label="Leave" onClick={onClose} />
                <span class="mode">{examName(node)} · {index + 1} of {questions.length}</span>
                <span class="muted">{test ? "4 to pass" : `${answers.filter((a) => a.right).length} right`}</span>
            </header>
            <div class="segments exam-bar">{questions.map((x, i) => <i key={x.id} class={i < answers.length ? (test || answers[i].right ? "done" : "miss") : i === index ? "here" : ""} />)}</div>
            <div class="stack check-head" style={{ gap: "10px" }}><span class="topic-line">{test ? shortUnit(node.unit!) : q.topic}</span>
                {test && <span class="muted">Answers and explanations come at the end.</span>}</div>
            <section class="card question">
                <QuestionBody q={q} chosen={chosen} marked={checked} onPick={setChosen} />
            </section>
            {!checked
                ? <div class="foot"><button class="main" disabled={chosen === null} onClick={test ? next : check}>{!test ? "Check" : last ? "See the result" : "Next question"}</button></div>
                : <>
                    <Verdict q={q} chosen={chosen!} right={right} text={right ? "Right!" : "Not quite yet"}
                        after={!right && node.kind === "boss" ? "You’ll see this again before the result." : ""} />
                    <Explanation text={q.explanation} />
                    <div class="foot"><button class="main" onClick={next}>{last ? "See the result" : "Next question"}</button></div>
                </>}
        </main>
    );
}

const TEST_TEXT = {
    skip: { passed: "This unit is passed. You can still play its lessons any time.", failed: "Nothing has changed. Start with the first lesson, or try again tomorrow." },
    gold: { passed: "You still knew it on a later day. This unit is gold now.", failed: "The unit stays passed, and each miss joins your fixes. Try again tomorrow." },
};

/** The result of a boss, tower or castle: passed or not, the score, and the topics to play again. */
function ExamDone({ bank, node, result, missed: misses, onMap, onAgain }: { bank: Bank; node: MapNode; result: ExamResult; missed: Miss[]; onMap: () => void; onAgain: () => void }) {
    const right = result.answers.filter((a) => a.right).length;
    const passed = examPasses(result);
    const need = Math.ceil(examRule(node, bank).pass * result.answers.length - 1e-9);
    const missed = missedTopics(result);
    const test = unitTestKind(node.id);
    return (
        <main class="page">
            {passed && <Cheer />}
            <section class="hero result done-hero">
                <Bloom total={result.answers.length} marks={result.answers.map((a) => a.right)} />
                <span class="muted">{examName(node)}{node.unit !== null ? ` · ${shortUnit(node.unit)}` : ` · ${node.worldName}`}</span>
                <span class="huge">{!passed ? "Not yet" : test === "skip" ? "Skipped" : test === "gold" ? "Gold" : "Passed"}</span>
                <span class="muted">{right} of {result.answers.length} right. {need} needed to pass.</span>
                {test && <span class="muted">{TEST_TEXT[test][passed ? "passed" : "failed"]}</span>}
                {node.kind === "castle" && <span class="muted">Practice goal only. This result does not predict an official exam score.</span>}
            </section>
            {test ? misses.map(({ question: q, chosen }) => (
                <section class="card test-miss" key={q.id}>
                    <div class="row"><span class="topic-line">{q.topic}</span><Speak text={`${q.text} The best answer is: ${q.options[q.answer]}. ${q.explanation}`} label="Read this question and its answer aloud" /></div>
                    <h2>{q.text}</h2>
                    <p class="note try with-mark"><Glyph d={CROSS} /><span><small>Your answer</small>{letter(chosen)}. {q.options[chosen]}</span></p>
                    <p class="note good with-mark"><Glyph d={TICK} /><span><small>Best answer</small>{letter(q.answer)}. {q.options[q.answer]}</span></p>
                    <p class="explain">{q.explanation}</p>
                </section>
            )) : missed.length > 0 && (
                <section class="card list">
                    <b>{passed ? "Worth another look" : "Play these stages again"}</b>
                    {missed.map((t) => <div class="topic-row" key={t}><span class="dot low" /><span>{t}</span></div>)}
                </section>
            )}
            <div class="grow" />
            <button class="main" onClick={onMap}>{passed ? "Continue on the map" : "Back to the map"}</button>
            {!passed && !test && <button class="plain" onClick={onAgain}>Try again</button>}
        </main>
    );
}
