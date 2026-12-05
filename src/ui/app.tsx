import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import type { Card, CardKind, Pack } from "../core/pack";
import { DAILY_GOAL, finishRound, nextRound, type Round, roundsToday, type Study, topicState, type TopicState } from "../core/rounds";
import { dayOf } from "../core/score";
import type { Bank } from "../core/types";
import unit14 from "../../packs/cia-part-2-unit-14.json";
import { load, openQuestionFile, saveStudy } from "../store";
import { Bloom, FileButton, Icon, IconButton } from "./parts";

const pack = unit14 as Pack;
const letter = (i: number) => "ABCDEFGH"[i];

export function mount(root: Element) {
    render(<App />, root);
}

type Screen =
    | { name: "home" }
    | { name: "feed"; round: Round }
    | { name: "check"; round: Round }
    | { name: "done" };

function App() {
    const [data, setData] = useState<{ bank: Bank | null; study: Study } | null>(null);
    const [screen, setScreen] = useState<Screen>({ name: "home" });
    useEffect(() => { void load().then(setData); }, []);
    useEffect(() => scrollTo(0, 0), [screen]);
    if (data === null) return null;
    const { bank, study } = data;

    const start = () => {
        const round = nextRound(pack, bank, study, Date.now());
        setScreen(round === null ? { name: "home" } : { name: "feed", round });
    };
    const finish = (round: Round, right: boolean, sure: boolean) => {
        const next = finishRound(study, round, { topic: round.topic.topic, questionId: round.question!.id, right, sure, at: Date.now() });
        setData({ bank, study: next });
        void saveStudy(next);
        return next;
    };
    if (screen.name === "feed") return <Feed round={screen.round} onDone={() => setScreen({ name: "check", round: screen.round })} onClose={() => setScreen({ name: "home" })} />;
    if (screen.name === "check") {
        return <Check round={screen.round} onAnswer={finish}
            onNext={(after) => (roundsToday(after, Date.now()) === DAILY_GOAL ? setScreen({ name: "done" }) : startFrom(after))} />;
    }
    if (screen.name === "done") return <Done study={study} onMore={start} onHome={() => setScreen({ name: "home" })} />;
    return <Home bank={bank} study={study} onStart={start} onBank={(b) => setData({ bank: b, study })} />;

    function startFrom(after: Study) {
        const round = nextRound(pack, bank, after, Date.now());
        setScreen(round === null ? { name: "home" } : { name: "feed", round });
    }
}

const STATE_LABEL: Record<TopicState, [string, string]> = {
    new: ["New", ""], learning: ["Learning", "ok"], known: ["Known", "good"], due: ["Review due", "ok"], weak: ["Weak", "low"],
};

/** Days in a row with a finished round. Today does not break it until it is over. */
function streak(study: Study, now: number): number {
    const days = new Set(study.results.map((r) => dayOf(r.at)));
    let day = dayOf(now);
    if (!days.has(day)) day--;
    let count = 0;
    while (days.has(day--)) count++;
    return count;
}

function Home({ bank, study, onStart, onBank }: { bank: Bank | null; study: Study; onStart: () => void; onBank: (b: Bank) => void }) {
    const [notice, setNotice] = useState("");
    const now = Date.now();
    const today = roundsToday(study, now);
    const next = nextRound(pack, bank, study, now);
    const unit = pack.topics[0].unit.replace(/^Study Unit (\d+): /, "Unit $1 · ");
    return (
        <main class="page">
            <div class="stack">
                <span class="muted">{pack.subject} · {unit}</span>
                <h1>Study Studio</h1>
            </div>
            <section class="hero home-hero">
                <div class="row" style={{ alignItems: "center" }}>
                    <GoalRing done={today} />
                    <div class="stack" style={{ flex: 1, gap: "6px" }}>
                        <span class="big">{today >= DAILY_GOAL ? "Goal reached" : today === 0 ? "Ready when you are" : `${DAILY_GOAL - today} to go`}</span>
                        <span class="muted">Each round: 4 quick cards, then one exam question.</span>
                        <span class="streak"><Glyph d={FLAME} />{streak(study, now)} day streak</span>
                    </div>
                </div>
                {bank !== null && next !== null && (
                    <button class="main" onClick={onStart}>{today >= DAILY_GOAL ? "One more round" : today === 0 ? "Start" : "Next round"}</button>
                )}
                {bank !== null && next === null && <span class="muted">Every topic is known. Reviews come back 3 days after each.</span>}
            </section>
            {bank === null && (
                <section class="card">
                    <span class="emblem"><Icon name="file" /></span>
                    <div class="stack"><h2>Open your question file</h2>
                        <span class="muted">The check questions come from your own bank: Test Prep Studio's question file (.json).</span></div>
                    {notice !== "" && <p class="note bad">{notice}</p>}
                    <FileButton id="bank" accept=".json" class="main" onFiles={([file]) => void (async () => {
                        const b = await openQuestionFile(await file.text());
                        if (b === null) setNotice("That is not a Test Prep Studio question file.");
                        else onBank(b);
                    })()}>Choose file</FileButton>
                </section>
            )}
            <h2>Topics</h2>
            <section class="card list">
                {pack.topics.map((t) => {
                    const [label, tone] = STATE_LABEL[topicState(study, t.topic, now)];
                    return (
                        <div class="topic-row" key={t.topic}>
                            <span class={`dot ${tone}`} />
                            <div class="stack" style={{ flex: 1 }}>
                                <b>{t.topic}</b>
                                {label === "Weak" && <span class="muted">Study its cards in Flashcard Studio too.</span>}
                            </div>
                            <span class={`pill ${tone}`}>{label}</span>
                        </div>
                    );
                })}
            </section>
        </main>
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
    const next = after === null ? null : nextRound(pack, null, after, Date.now());
    const whatNext = state === "weak" ? "Marked weak. Moving on, and it will come back later."
        : state === "known" ? "Known. It comes back for a quick review in 3 days."
            : next?.topic.topic === round.topic.topic ? "Next: the same topic from another angle, then a different question."
                : "Next: a new topic.";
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
                    <div class="foot"><button class="main" onClick={() => onNext(after)}>Continue</button></div>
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
