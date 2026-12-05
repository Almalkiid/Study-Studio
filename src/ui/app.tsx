import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import type { Card, CardKind, Pack } from "../core/pack";
import { DAILY_GOAL, finishRound, nextRound, type Round, roundsToday, type Study, topicState, type TopicState } from "../core/rounds";
import { dayOf } from "../core/score";
import type { Bank } from "../core/types";
import unit14 from "../../packs/cia-part-2-unit-14.json";
import { load, openQuestionFile, saveStudy } from "../store";
import { FileButton, Icon, IconButton } from "./parts";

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
            <section class="hero">
                <div class="stack">
                    <span class="muted">Today</span>
                    <span class="huge">{today}<small class="big"> / {DAILY_GOAL}</small></span>
                    <span class="muted">{today >= DAILY_GOAL ? "Goal reached. Nice work." : "rounds. Each is a few quick cards, then one question."}</span>
                </div>
                <div class="key"><span>{streak(study, now)} day streak</span></div>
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
                        <div class="stack" key={t.topic} style={{ justifyContent: "center", gap: "6px" }}>
                            <div class="row"><b>{t.topic}</b><span class={`pill ${tone}`}>{label}</span></div>
                            {label === "Weak" && <span class="muted">Study its cards in Flashcard Studio too.</span>}
                        </div>
                    );
                })}
            </section>
        </main>
    );
}

const KIND: Record<CardKind, string> = { explain: "Quick idea", myth: "Myth or fact?", pick: "Pick one", scenario: "What would you do?", spot: "Spot the gap" };
const MODE = { new: "New topic", angle: "Another angle", review: "Quick review" };

/** Full-screen cards, one under the next. The next card appears only once this one is answered. */
function Feed({ round, onDone, onClose }: { round: Round; onDone: () => void; onClose: () => void }) {
    const [picks, setPicks] = useState<number[]>([]);
    const slides = useRef<(HTMLElement | null)[]>([]);
    const shown = round.cards.slice(0, picks.length + 1);
    const goTo = (i: number) => slides.current[i]?.scrollIntoView({ behavior: "smooth" });
    return (
        <div class="feed">
            <div class="feed-top">
                <IconButton name="close" label="Close" onClick={onClose} />
                <span class="pill ok">{MODE[round.mode]}</span>
            </div>
            {shown.map((card, i) => (
                <section class="slide" key={card.id} ref={(el) => { slides.current[i] = el; }}>
                    <span class="muted">{round.topic.topic} · card {i + 1} of {round.cards.length}</span>
                    <FeedCard card={card} pick={picks[i]} onPick={(p) => {
                        if (picks[i] !== undefined) return;
                        setPicks([...picks, p]);
                        if (i + 1 < round.cards.length) setTimeout(() => goTo(i + 1), 900);
                    }} />
                    {picks[i] !== undefined && (i + 1 < round.cards.length
                        ? <button class="plain with-icon" onClick={() => goTo(i + 1)}>Next card<span class="up"><Icon name="next" /></span></button>
                        : <button class="main" onClick={onDone}>Question time</button>)}
                </section>
            ))}
        </div>
    );
}

function FeedCard({ card, pick, onPick }: { card: Card; pick: number | undefined; onPick: (i: number) => void }) {
    const graded = card.kind !== "explain";
    const done = pick !== undefined;
    return (
        <article class={`card feed-card kind-${card.kind}`}>
            <span class="pill">{KIND[card.kind]}</span>
            <h1>{card.prompt}</h1>
            <div class={card.choices.length === 2 ? "pair" : "options"}>
                {card.choices.map((text, i) => {
                    const mark = !done || !graded ? "" : i === card.answer ? "right" : i === pick ? "wrong" : "";
                    return <button class={`option ${mark}`} key={i} aria-pressed={pick === i} disabled={done} onClick={() => onPick(i)}>{text}</button>;
                })}
            </div>
            {done && (
                <p class={`note ${!graded ? "" : pick === card.answer ? "good" : "bad"}`}>
                    {graded && <b>{pick === card.answer ? "Yes! " : "Not quite. "}</b>}{card.why}
                </p>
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
            <div class="row"><span class="pill ok">One question</span><span class="muted">{round.topic.topic}</span></div>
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
                    <p class={`note ${right ? "good" : "bad"}`}>
                        <b>{right ? (sure ? "Right!" : "Right, but you weren't sure.") : `Not this time. You chose ${letter(chosen!)}.`}</b>
                        {!right && ` The answer is ${letter(q.answer)}: ${q.options[q.answer]}`}
                    </p>
                    <section class="card"><p>{q.explanation}</p></section>
                    <p class="note">{whatNext}</p>
                    <div class="foot"><button class="main" onClick={() => onNext(after)}>Continue</button></div>
                </>}
        </main>
    );
}

function Done({ study, onMore, onHome }: { study: Study; onMore: () => void; onHome: () => void }) {
    const now = Date.now();
    const today = study.results.filter((r) => dayOf(r.at) === dayOf(now));
    return (
        <main class="page">
            <section class="hero">
                <span class="huge">Done</span>
                <div class="stack">
                    <span class="big">{today.length} rounds today</span>
                    <span class="muted">{today.filter((r) => r.right).length} of {today.length} questions right · {streak(study, now)} day streak</span>
                </div>
                <span class="muted">That's today's goal. Short and often beats long and rare.</span>
            </section>
            <div class="grow" />
            <button class="main" onClick={onHome}>Home</button>
            <button class="plain" onClick={onMore}>One more round</button>
        </main>
    );
}
