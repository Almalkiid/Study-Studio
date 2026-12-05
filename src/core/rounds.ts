import type { Card, Pack, TopicPack } from "./pack";
import { dayOf } from "./score";
import type { Bank, Question } from "./types";

/** The answer to a round's one check question. */
export interface CheckResult {
    topic: string;
    questionId: string;
    right: boolean;
    sure: boolean;
    at: number;
}

export interface Study {
    /** One per finished round, oldest first */
    results: CheckResult[];
    /** Card ids in the order they were shown */
    shown: string[];
    /** Bosses, towers and the castle taken on the map. Missing in records saved before the map. */
    exams?: ExamResult[];
}

/** One sitting of a boss, tower or castle: each question and whether it was answered right */
export interface ExamResult {
    id: string;
    at: number;
    answers: { id: string; topic: string; right: boolean }[];
}

export type Mode = "new" | "angle" | "review";

export interface Round {
    topic: TopicPack;
    mode: Mode;
    cards: Card[];
    /** null when no question bank is loaded */
    question: Question | null;
}

export type TopicState = "new" | "learning" | "known" | "due" | "weak";

export const DAILY_GOAL = 5;
const REVIEW_AFTER = 3 * 86_400_000;
type Random = () => number;

export const emptyStudy = (): Study => ({ results: [], shown: [], exams: [] });

/**
 * Where a topic stands, from its last check answers. Right and sure makes it known, and due for review three days
 * later. Two wrong in a row makes it weak. Anything else is still being learned.
 */
export function topicState(study: Study, topic: string, now: number): TopicState {
    const own = study.results.filter((r) => r.topic === topic);
    const last = own.at(-1);
    if (last === undefined) return "new";
    if (last.right && last.sure) return now - last.at >= REVIEW_AFTER ? "due" : "known";
    if (!last.right && own.length >= 2 && !own[own.length - 2].right) return "weak";
    return "learning";
}

const ORDER: TopicState[] = ["due", "learning", "new", "weak"];

/** The next round, or null when every topic is known and none is due. A topic the bank cannot check is left out. */
export function nextRound(pack: Pack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round | null {
    const usable = pack.topics.filter((t) => bank === null || questionsFor(bank, t).length > 0);
    for (const state of ORDER) {
        const topic = usable.find((t) => topicState(study, t.topic, now) === state);
        if (topic === undefined) continue;
        const mode: Mode = state === "due" ? "review" : state === "new" ? "new" : "angle";
        return { topic, mode, cards: cardsFor(topic, mode, study), question: bank === null ? null : pickCheck(bank, topic, study, random) };
    }
    return null;
}

/**
 * A new topic: a guess first (asking before teaching helps that point stick), then 2 explanations, then 1 more question.
 * Another angle: 1 new explanation, then 1 question. A review tests memory, so it is 2 questions and no explanation.
 */
function cardsFor(topic: TopicPack, mode: Mode, study: Study): Card[] {
    const pick = (angle: boolean, explain: boolean) =>
        topic.cards.filter((c) => (c.angle === true) === angle && (c.kind === "explain") === explain);
    if (mode === "new") {
        const [guess, after] = pick(false, false);
        return [guess, ...pick(false, true).slice(0, 2), after];
    }
    if (mode === "angle") return [...leastSeen(pick(true, true), study, 1), ...leastSeen(pick(true, false), study, 1)];
    return leastSeen(pick(false, false), study, 2);
}

/** The round for one stage on the map: a new topic is taught, a known one is reviewed, anything else gets another angle. */
export function stageRound(topic: TopicPack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round {
    const state = topicState(study, topic.topic, now);
    const mode: Mode = state === "new" ? "new" : state === "known" || state === "due" ? "review" : "angle";
    return { topic, mode, cards: cardsFor(topic, mode, study), question: bank === null ? null : pickCheck(bank, topic, study, random) };
}

/** Cards never shown come first, then those shown longest ago, keeping the pack's order. */
function leastSeen(cards: Card[], study: Study, count: number): Card[] {
    const last = (c: Card) => study.shown.lastIndexOf(c.id);
    return cards.map((c, i) => ({ c, i, seen: last(c) })).sort((a, b) => a.seen - b.seen || a.i - b.i).slice(0, count).map((x) => x.c);
}

const questionsFor = (bank: Bank, topic: TopicPack) => bank.questions.filter((q) => q.topic === topic.topic && q.unit === topic.unit);

/** A question on the topic not used before, else the one used longest ago. null when the bank has none. */
export function pickCheck(bank: Bank, topic: TopicPack, study: Study, random: Random = Math.random): Question | null {
    const all = questionsFor(bank, topic);
    if (all.length === 0) return null;
    const used = new Map(study.results.map((r) => [r.questionId, r.at]));
    const fresh = all.filter((q) => !used.has(q.id));
    if (fresh.length > 0) return fresh[Math.floor(random() * fresh.length)];
    return all.reduce((a, b) => (used.get(b.id)! < used.get(a.id)! ? b : a));
}

export const finishRound = (study: Study, round: Round, result: CheckResult): Study => ({
    ...study,
    results: [...study.results, result],
    shown: [...study.shown, ...round.cards.map((c) => c.id)],
});

export const roundsToday = (study: Study, now: number) => study.results.filter((r) => dayOf(r.at) === dayOf(now)).length;
