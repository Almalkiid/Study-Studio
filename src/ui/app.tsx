import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { buildMap, examPasses, examRule, finishExam, type MapNode, missedTopics, pickExam, statusOf } from "../core/map";
import type { Card, CardKind, Pack } from "../core/pack";
import { DAILY_GOAL, type ExamResult, finishRound, type Round, roundsToday, stageRound, type Study, topicState } from "../core/rounds";
import { dayOf, examScore } from "../core/score";
import type { Bank, Question } from "../core/types";
import unit14 from "../../packs/cia-part-2-unit-14.json";
import { load, openQuestionFile, saveStudy } from "../store";
import { Bloom, FileButton, Icon, IconButton } from "./parts";

const pack = unit14 as Pack;
const letter = (i: number) => "ABCDEFGH"[i];

export function mount(root: Element) {
    render(<App />, root);
}

type Screen =
    | { name: "map" }
    | { name: "feed"; round: Round }
    | { name: "check"; round: Round }
    | { name: "exam"; node: MapNode; questions: Question[] }
    | { name: "exam-done"; node: MapNode; result: ExamResult }
    | { name: "done" };

function App() {
    const [data, setData] = useState<{ bank: Bank | null; study: Study } | null>(null);
    const [screen, setScreen] = useState<Screen>({ name: "map" });
    useEffect(() => { void load().then(setData); }, []);
    useEffect(() => { if (screen.name !== "map") scrollTo(0, 0); }, [screen]);
    if (data === null) return null;
    const { bank, study } = data;
    const keep = (next: Study) => {
        setData({ bank, study: next });
        void saveStudy(next);
    };

    const play = (node: MapNode) => {
        if (bank === null) return;
        if (node.kind === "stage") setScreen({ name: "feed", round: stageRound(node.topic!, bank, study, Date.now()) });
        else setScreen({ name: "exam", node, questions: pickExam(bank, node, study) });
    };
    const playCurrent = () => {
        if (bank === null) return setScreen({ name: "map" });
        const nodes = buildMap(bank, pack);
        const status = statusOf(nodes, study, Date.now());
        const node = nodes.find((n) => status.get(n.id)?.current);
        if (node === undefined) setScreen({ name: "map" });
        else play(node);
    };
    const finish = (round: Round, right: boolean, sure: boolean) => {
        const next = finishRound(study, round, { topic: round.topic.topic, questionId: round.question!.id, right, sure, at: Date.now() });
        keep(next);
        return next;
    };
    const toMap = () => setScreen({ name: "map" });

    if (screen.name === "feed") return <Feed round={screen.round} onDone={() => setScreen({ name: "check", round: screen.round })} onClose={toMap} />;
    if (screen.name === "check") {
        return <Check round={screen.round} onAnswer={finish}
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
    return <Home bank={bank} study={study} onPlay={play} onBank={(b) => setData({ bank: b, study })} />;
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

function Home({ bank, study, onPlay, onBank }: { bank: Bank | null; study: Study; onPlay: (n: MapNode) => void; onBank: (b: Bank) => void }) {
    const [notice, setNotice] = useState("");
    const now = Date.now();
    const today = roundsToday(study, now);
    return (
        <main class="page map-page">
            <div class="stack">
                <span class="muted">{pack.subject}</span>
                <h1>Study Studio</h1>
            </div>
            <section class="hero home-hero">
                <div class="row" style={{ alignItems: "center" }}>
                    <GoalRing done={today} />
                    <div class="stack" style={{ flex: 1, gap: "6px" }}>
                        <span class="big">{today >= DAILY_GOAL ? "Goal reached" : today === 0 ? "Ready when you are" : `${DAILY_GOAL - today} to go`}</span>
                        <span class="muted">Today's goal: 5 stages. Pass each one to open the next.</span>
                        <span class="streak"><Glyph d={FLAME} />{streak(study, now)} day streak</span>
                    </div>
                </div>
            </section>
            {bank === null ? (
                <section class="card">
                    <span class="emblem"><Icon name="file" /></span>
                    <div class="stack"><h2>Open your question file</h2>
                        <span class="muted">The map and its exams come from your own bank: Test Prep Studio's question file (.json).</span></div>
                    {notice !== "" && <p class="note bad">{notice}</p>}
                    <FileButton id="bank" accept=".json" class="main" onFiles={([file]) => void (async () => {
                        const b = await openQuestionFile(await file.text());
                        if (b === null) setNotice("That is not a Test Prep Studio question file.");
                        else onBank(b);
                    })()}>Choose file</FileButton>
                </section>
            ) : <SagaMap bank={bank} study={study} onPlay={onPlay} />}
        </main>
    );
}

const WORLD_ICON = "M3 20h18M5 20V9l4-3 4 3v11M13 20v-7l3-2 3 2v7M8 12h2M8 16h2";
const TOWER = "M6 21V9h12v12M4 9h16M7 9V5h2v2h2V5h2v2h2V5h2v4M10 21v-4a2 2 0 0 1 4 0v4";
const CROWN = "M3 8l4 4 5-7 5 7 4-4-2 11H5zM5 21h14";
const LOCK = "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2";
const STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z";
const SHIFT = [0, 1, 2, 1, 0, -1, -2, -1];
const shortUnit = (unit: string) => unit.replace(/^Study Unit (\d+): /, "Unit $1 · ");

/** The path: worlds (sections), areas (units) with their stages (topics) and a boss, a tower per world, the castle last. */
function SagaMap({ bank, study, onPlay }: { bank: Bank; study: Study; onPlay: (n: MapNode) => void }) {
    const [toast, setToast] = useState("");
    const now = Date.now();
    const nodes = buildMap(bank, pack);
    const status = statusOf(nodes, study, now);
    useEffect(() => { document.querySelector(".node.current")?.scrollIntoView({ block: "center" }); }, []);
    useEffect(() => {
        if (toast === "") return;
        const t = setTimeout(() => setToast(""), 2600);
        return () => clearTimeout(t);
    }, [toast]);
    const tap = (n: MapNode) => {
        const st = status.get(n.id)!;
        if (!n.playable) setToast(n.unit === null ? "Opens once its units have cards." : `Cards for ${shortUnit(n.unit).split(" · ")[0]} are coming.`);
        else if (!st.unlocked) setToast("Pass the stop before it first.");
        else onPlay(n);
    };
    const worlds = [...new Set(nodes.map((n) => n.world))];
    return (
        <div class="saga">
            {![...status.values()].some((st) => st.current) && (
                <p class="note centred">You've cleared every stop that has cards. The next units' cards are on the way. Stages that glow are due for review.</p>
            )}
            {worlds.map((w) => {
                const own = nodes.filter((n) => n.world === w);
                const playable = own.filter((n) => n.playable);
                const passed = playable.filter((n) => status.get(n.id)!.passed).length;
                const stars = own.reduce((sum, n) => sum + status.get(n.id)!.stars, 0);
                let lastUnit: string | null = null;
                return (
                    <section class={`world world-${w % 3}`} key={w}>
                        <header class="world-banner">
                            <span class="glyph"><Glyph d={WORLD_ICON} /></span>
                            <div class="stack" style={{ gap: "2px", flex: 1 }}>
                                <span class="topic-line">World {w + 1}</span>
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
                                const label = n.kind === "boss" ? "Boss" : n.kind === "tower" ? "World tower" : n.kind === "castle" ? "Final castle" : n.topicName;
                                return (
                                    <div key={n.id} class="stop-wrap">
                                        {area && <div class="area"><span>{shortUnit(n.unit!)}</span></div>}
                                        {n.kind === "castle" && <div class="area"><span>The final exam</span></div>}
                                        <div class="stop" style={{ transform: `translateX(${SHIFT[i % SHIFT.length] * 46}px)` }}>
                                            {st.current && <span class="start-bubble">{n.kind === "stage" ? "Start" : "Take it"}</span>}
                                            <button class={`node ${n.kind} ${state}${st.due ? " due" : ""}`} aria-label={`${label}${st.passed ? ", passed" : ""}`} onClick={() => tap(n)}>
                                                {n.kind === "stage" ? (state === "locked" ? <Glyph d={LOCK} /> : <b>{n.number}</b>)
                                                    : <Glyph d={n.kind === "castle" ? CROWN : TOWER} />}
                                            </button>
                                            {n.kind === "stage" && st.passed && (
                                                <span class="stars">{[1, 2, 3].map((k) => <i key={k} class={k <= st.stars ? "on" : ""}><Glyph d={STAR} /></i>)}</span>
                                            )}
                                            <span class="stop-label">{state === "soon" && n.kind === "stage" ? "Cards coming" : label}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                );
            })}
            {toast !== "" && <div class="toast" role="status">{toast}</div>}
        </div>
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
function Feed({ round, onDone, onClose }: { round: Round; onDone: () => void; onClose: () => void }) {
    const [picks, setPicks] = useState<number[]>([]);
    const slides = useRef<(HTMLElement | null)[]>([]);
    const shown = round.cards.slice(0, picks.length + 1);
    const goTo = (i: number) => slides.current[i]?.scrollIntoView({ behavior: "smooth" });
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
                    <FeedCard card={card} topic={round.topic.topic} pick={picks[i]} onPick={(p) => {
                        if (picks[i] !== undefined) return;
                        setPicks([...picks, p]);
                        if (i + 1 < round.cards.length) setTimeout(() => goTo(i + 1), 1400);
                    }} />
                    {picks[i] !== undefined && (i + 1 < round.cards.length
                        ? <button class="next-card" onClick={() => goTo(i + 1)}>Next card<span class="up"><Icon name="next" /></span></button>
                        : <button class="main go" onClick={onDone}>Question time<Icon name="next" /></button>)}
                </section>
            ))}
        </div>
    );
}

function FeedCard({ card, topic, pick, onPick }: { card: Card; topic: string; pick: number | undefined; onPick: (i: number) => void }) {
    const graded = card.kind !== "explain";
    const done = pick !== undefined;
    const right = pick === card.answer;
    const kind = KIND[card.kind];
    return (
        <article class={`feed-card kind-${card.kind}`}>
            <div class="row">
                <span class="kind"><span class="glyph"><Glyph d={kind.icon} /></span>{kind.label}</span>
            </div>
            <span class="topic-line">{topic}</span>
            <h1>{card.prompt}</h1>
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
                </div>
            )}
        </article>
    );
}

/** The one exam question that decides the next round. */
function Check({ round, onAnswer, onNext }: {
    round: Round; onAnswer: (round: Round, right: boolean, sure: boolean) => Study; onNext: (after: Study) => void;
}) {
    const [chosen, setChosen] = useState<number | null>(null);
    const [sure, setSure] = useState(true);
    const [after, setAfter] = useState<Study | null>(null);
    const q = round.question!;
    const right = chosen === q.answer;
    const state = after === null ? null : topicState(after, round.topic.topic, Date.now());
    const whatNext = right && sure ? "Stage passed. The next stop on the map is open, and this one comes back for review in 3 days."
        : state === "weak" ? "Marked weak. Play this stage again: each time brings a new angle and a different question."
            : "Not passed yet. Play this stage again for another angle and a different question.";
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
                    <div class="pair">
                        <button class="plain sure" aria-pressed={sure} onClick={() => setSure(true)}>Sure</button>
                        <button class="plain unsure" aria-pressed={!sure} onClick={() => setSure(false)}>Unsure</button>
                    </div>
                    <button class="main" disabled={chosen === null} onClick={() => setAfter(onAnswer(round, right, sure))}>Check</button>
                </div>
                : <>
                    <p class={`note centred ${right ? "good" : "bad"}`}>
                        <b>{right ? (sure ? "Right!" : "Right, but you weren't sure.") : `Not this time. You chose ${letter(chosen!)}.`}</b>
                        {!right && ` The answer is ${letter(q.answer)}: ${q.options[q.answer]}`}
                    </p>
                    <section class="card"><p class="explain">{q.explanation}</p></section>
                    <p class="note centred">{whatNext}</p>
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
    const [started] = useState(Date.now());
    const q = questions[index];
    const right = chosen === q.answer;
    const last = index === questions.length - 1;
    const minutes = Math.floor((Date.now() - started) / 60_000);
    const check = () => {
        setChecked(true);
        setAnswers([...answers, { id: q.id, topic: q.topic, right }]);
    };
    const next = () => {
        if (last) return onFinish({ id: node.id, at: Date.now(), answers });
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
                <span class="muted">{node.kind === "castle" ? `${minutes} of 120 min` : `${answers.filter((a) => a.right).length} right`}</span>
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
    const points = node.kind === "castle"
        ? examScore(bank, result.answers.map((a) => ({ id: a.id, at: result.at, chosen: 0, sure: true, right: a.right })))
        : null;
    return (
        <main class="page">
            <section class="hero result done-hero">
                <Bloom total={result.answers.length} marks={result.answers.map((a) => a.right)} />
                <span class="muted">{EXAM_NAME[node.kind]}{node.unit !== null ? ` · ${shortUnit(node.unit)}` : ` · ${node.worldName}`}</span>
                <span class="huge">{passed ? "Passed" : "Not yet"}</span>
                <span class="muted">{right} of {result.answers.length} right. {need} needed to pass.</span>
                {typeof points === "number" && <span class="muted">Estimated exam score {points} of 750 (600 passes).</span>}
            </section>
            {missed.length > 0 && (
                <section class="card list">
                    <b>{passed ? "Worth another look" : "Play these stages again"}</b>
                    {missed.map((t) => <div class="topic-row" key={t}><span class="dot low" /><span>{t}</span></div>)}
                </section>
            )}
            <div class="grow" />
            <button class="main" onClick={onMap}>{passed ? "Continue on the map" : "Back to the map"}</button>
            {!passed && <button class="plain" onClick={onAgain}>Try again with new questions</button>}
        </main>
    );
}
