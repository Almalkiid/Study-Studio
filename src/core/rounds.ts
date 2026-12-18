import { conceptProgress } from "./learning";
import type { Card, Pack, TopicPack } from "./pack";
import { dayOf } from "./score";
import type { Bank, Question } from "./types";

/** The answer to a round's one check question. */
export interface CheckResult {
    eventId?: string;
    topic: string;
    questionId: string;
    /** Optional on pre-course backups. */
    unit?: string;
    shown?: string[];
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
    eventId?: string;
    id: string;
    at: number;
    answers: { id: string; topic: string; unit?: string; right: boolean }[];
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
type Random = () => number;

export const emptyStudy = (): Study => ({ results: [], shown: [], exams: [] });

type Topic = Pick<TopicPack, "topic" | "unit">;

/** Older records have only names. Use their bank question ID to disambiguate repeated names. */
export function resolveUnits(study: Study, bank: Bank): Study {
    const units = new Map<string, Set<string>>();
    const add = (key: string, unit: string) => {
        if (!units.has(key)) units.set(key, new Set());
        units.get(key)!.add(unit);
    };
    for (const q of bank.questions) {
        add(JSON.stringify([q.topic, q.id]), q.unit);
        add(JSON.stringify([q.topic]), q.unit);
    }
    const unitOf = (id: string, topic: string) => {
        const candidates = units.get(JSON.stringify([topic, id])) ?? units.get(JSON.stringify([topic]));
        // Preserve ambiguous records without awarding the same pass in multiple units.
        return candidates?.size === 1 ? [...candidates][0] : undefined;
    };
    return {
        ...study,
        results: study.results.map((r) => r.unit === undefined ? { ...r, unit: unitOf(r.questionId, r.topic) } : r),
        exams: (study.exams ?? []).map((e) => ({
            ...e, answers: e.answers.map((a) => a.unit === undefined ? { ...a, unit: unitOf(a.id, a.topic) } : a),
        })),
    };
}

export function topicState(study: Study, topic: Topic | string, now: number): TopicState {
    return conceptProgress(study, topic, now).state;
}

export function nextRound(pack: Pack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round | null {
    let best: TopicPack | undefined;
    let rank = Infinity;
    for (const t of pack.topics) {
        const ids = bank ? questionsFor(bank, t).map((q) => q.id) : undefined;
        if (ids?.length === 0) continue;
        const next = conceptProgress(study, t, now, ids).priority;
        if (next < rank) {
            best = t;
            rank = next;
        }
    }
    return best ? stageRound(best, bank, study, now, random) : null;
}

/**
 * A new topic: a guess first (asking before teaching helps that point stick), then 2 explanations, then 1 more question.
 * Another angle: alternate explanations and questions. Repeated misses get a second worked example.
 * A review tests memory, so it is 2 questions and no explanation.
 */
function cardsFor(topic: TopicPack, mode: Mode, study: Study, weak: boolean): Card[] {
    const pick = (angle: boolean, explain: boolean) =>
        topic.cards.filter((c) => (c.angle === true) === angle && (c.kind === "explain") === explain);
    if (mode === "new") {
        const [guess, after] = pick(false, false);
        return [guess, ...pick(false, true).slice(0, 2), after];
    }
    if (mode === "angle") {
        const pairs = weak ? 2 : 1;
        const ideas = leastSeen(pick(true, true), study, pairs);
        const questions = leastSeen(pick(true, false), study, pairs);
        return ideas.flatMap((idea, i) => [idea, questions[i]]);
    }
    return leastSeen([...pick(false, false), ...pick(true, false)], study, 2);
}

/** The round for one stage on the map: a new topic is taught, a known one is reviewed, anything else gets another angle. */
export function stageRound(topic: TopicPack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round {
    const questions = bank ? questionsFor(bank, topic) : [];
    const { state, reviewId, avoidId } = conceptProgress(study, topic, now, questions.map((q) => q.id));
    const mode: Mode = state === "new" ? "new" : state === "known" || state === "due" ? "review" : "angle";
    const scheduled = questions.find((q) => q.id === reviewId);
    const question = scheduled ?? (bank === null ? null : pickCheck(bank, topic, study, random, avoidId));
    return { topic, mode, cards: cardsFor(topic, mode, study, state === "weak"), question };
}

/** Cards never shown come first, then those shown longest ago, keeping the pack's order. */
function leastSeen(cards: Card[], study: Study, count: number): Card[] {
    const last = (c: Card) => study.shown.lastIndexOf(c.id);
    return cards.map((c, i) => ({ c, i, seen: last(c) })).sort((a, b) => a.seen - b.seen || a.i - b.i).slice(0, count).map((x) => x.c);
}

const questionsFor = (bank: Bank, topic: TopicPack) => bank.questions.filter((q) => q.topic === topic.topic && q.unit === topic.unit);

/** A question on the topic not used before, else the one used longest ago. null when the bank has none. */
export function pickCheck(bank: Bank, topic: TopicPack, study: Study, random: Random = Math.random, avoidId: string | null = null): Question | null {
    const questions = questionsFor(bank, topic);
    if (questions.length === 0) return null;
    const other = questions.filter((q) => q.id !== avoidId);
    const all = other.length ? other : questions;
    const used = new Map(study.results.map((r) => [r.questionId, r.at]));
    for (const exam of study.exams ?? []) {
        for (const a of exam.answers) used.set(a.id, Math.max(used.get(a.id) ?? -Infinity, exam.at));
    }
    const fresh = all.filter((q) => !used.has(q.id));
    if (fresh.length > 0) return fresh[Math.floor(random() * fresh.length)];
    return all.reduce((a, b) => (used.get(b.id)! < used.get(a.id)! ? b : a));
}

export function finishRound(study: Study, round: Round, result: CheckResult): Study {
    const shown = round.cards.map((c) => c.id);
    return {
        ...study,
        results: [...study.results, { ...result, unit: round.topic.unit, shown }],
        shown: [...study.shown, ...shown],
    };
}

export const roundsToday = (study: Study, now: number) => study.results.filter((r) => dayOf(r.at) === dayOf(now)).length;
