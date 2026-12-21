import type { Signal } from "./signals";
import { courses } from "../subjects";
import { conceptProgress, matches, type ConceptProgress } from "./learning";
import { seenBlanks } from "./blanks";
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
    /** Optional, ungraded evidence and prerequisite edits. */
    signals?: Signal[];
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
        return [...ideas.flatMap((idea, i) => [idea, questions[i]]), ...leastSeen(seenBlanks(topic, study.shown), study, 1)];
    }
    // A review ends with a picture to complete when the learner has already seen one of the topic's drawings.
    return [...leastSeen([...pick(false, false), ...pick(true, false)], study, 2), ...leastSeen(seenBlanks(topic, study.shown), study, 1)];
}

/** Author estimates for the five checks of each starter lesson, indexed by stable ID.
 * 0 identifies a definition or direct substitution, 1 an application, 2 a transfer,
 * comparison or multi-step task. Never infer the demand of an uploaded question. */
const bands: Record<string, number[]> = {
    "statistics/1/1": [1, 0, 0, 2, 1],
    "statistics/1/2": [0, 1, 2, 1, 0],
    "statistics/1/3": [0, 1, 2, 1, 2],
    "statistics/2/1": [1, 0, 1, 0, 2],
    "statistics/2/2": [1, 1, 2, 0, 2],
    "statistics/2/3": [0, 0, 1, 2, 1],
    "physics/1/1": [1, 0, 0, 2, 1],
    "physics/1/2": [1, 1, 0, 2, 0],
    "physics/1/3": [1, 0, 2, 1, 2],
    "physics/2/1": [1, 1, 0, 0, 2],
    "physics/2/2": [0, 1, 2, 2, 1],
    "physics/2/3": [2, 1, 0, 1, 2],
};

export function checkBand(question: Question): number | undefined {
    // Use identity rather than trusting an arbitrary imported ID.
    if (!courses.statistics.bank.questions.includes(question) && !courses.physics.bank.questions.includes(question)) return;
    const [lesson, i] = question.id.split("/check/");
    return bands[lesson]?.[Number(i)];
}

export function supportFor(p: ConceptProgress, study: Study, topic: Topic) {
    // A run of uncertainty can warrant extra support even without two outright misses.
    const recent = p.state === "learning" && p.attempts >= 3
        ? study.results.filter((r) => matches(topic, r)).sort((a, b) => b.at - a.at).slice(0, 3) : [];
    const examples = p.state === "weak" || (recent.length === 3 && recent.every((r) => !r.right || !r.sure));
    const target = p.state === "weak" || p.state === "learning" ? 0 : p.distinct > 0 ? 2 : 1;
    return { examples, target };
}

/** The round for one stage on the map: a new topic is taught, a known one is reviewed, anything else gets another angle. */
export function stageRound(topic: TopicPack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round {
    const questions = bank ? questionsFor(bank, topic) : [];
    const progress = conceptProgress(study, topic, now, questions.map((q) => q.id));
    const { state, reviewId, avoidId } = progress;
    const { examples, target } = supportFor(progress, study, topic);
    const mode: Mode = state === "new" ? "new" : state === "known" || state === "due" ? "review" : "angle";
    const scheduled = questions.find((q) => q.id === reviewId);
    const question = scheduled ?? (bank === null ? null : pickCheck(bank, topic, study, random, avoidId, target));
    return { topic, mode, cards: cardsFor(topic, mode, study, examples), question };
}

/** Cards never shown come first, then those shown longest ago, keeping the pack's order. */
function leastSeen(cards: Card[], study: Study, count: number): Card[] {
    const last = (c: Card) => study.shown.lastIndexOf(c.id);
    return cards.map((c, i) => ({ c, i, seen: last(c) })).sort((a, b) => a.seen - b.seen || a.i - b.i).slice(0, count).map((x) => x.c);
}

const questionsFor = (bank: Bank, topic: TopicPack) => bank.questions.filter((q) => q.topic === topic.topic && q.unit === topic.unit);

/** A question on the topic not used before, else the one used longest ago. null when the bank has none. */
export function pickCheck(bank: Bank, topic: TopicPack, study: Study, random: Random = Math.random, avoidId: string | null = null, target = 1): Question | null {
    const questions = questionsFor(bank, topic);
    if (questions.length === 0) return null;
    const other = questions.filter((q) => q.id !== avoidId);
    const all = other.length ? other : questions;
    const used = new Map(study.results.map((r) => [r.questionId, r.at]));
    for (const exam of study.exams ?? []) {
        for (const a of exam.answers) used.set(a.id, Math.max(used.get(a.id) ?? -Infinity, exam.at));
    }
    const fresh = all.filter((q) => !used.has(q.id));
    if (fresh.length > 0) {
        const distance = (q: Question) => Math.abs((checkBand(q) ?? target) - target);
        const best = fresh.reduce((n, q) => Math.min(n, distance(q)), Infinity);
        const pool = fresh.filter((q) => distance(q) === best);
        return pool[Math.floor(random() * pool.length)];
    }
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
