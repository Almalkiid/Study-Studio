import type { Card, Pack, TopicPack } from "./pack";
import { dayOf } from "./score";
import type { Bank, Question } from "./types";

/** The answer to a round's one check question. */
export interface CheckResult {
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
export const REVIEW_AFTER = 3 * 86_400_000;
type Random = () => number;

export const emptyStudy = (): Study => ({ results: [], shown: [], exams: [] });

type Topic = Pick<TopicPack, "topic" | "unit">;
const matches = (target: Topic | string, event: { topic: string; unit?: string }) =>
    typeof target === "string" ? target === event.topic :
        target.topic === event.topic && event.unit === target.unit;

export const attemptsFor = (study: Study, topic: Topic) => study.results.filter((r) => matches(topic, r));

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

/** A missed assessment is outstanding until the learner passes another stage check.
 * Correct exam answers alone never award a stage or clear its review. */
export function topicState(study: Study, topic: Topic | string, now: number): TopicState {
    const own = study.results.filter((r) => matches(topic, r));
    const last = own.at(-1);
    const missed = study.exams?.some((e) => (!last || e.at > last.at) && e.answers.some((a) => !a.right && matches(topic, a)));
    if (missed) return "learning";
    if (!last) return "new";
    if (last.right && last.sure) return now - last.at >= REVIEW_AFTER ? "due" : "known";
    if (!last.right && own.at(-2)?.right === false) return "weak";
    return "learning";
}

/** Shared ordering for the free feed and the unlocked map. Keep earned stars independent of review work. */
export function priority(state: TopicState, passed: boolean): number {
    if (passed && (state === "learning" || state === "weak")) return 0;
    return { due: 1, learning: 2, new: 3, weak: 4, known: Infinity }[state];
}

export function nextRound(pack: Pack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round | null {
    let best: TopicPack | undefined;
    let rank = Infinity;
    for (const t of pack.topics) {
        if (bank && !questionsFor(bank, t).length) continue;
        const next = priority(topicState(study, t, now), attemptsFor(study, t).some((r) => r.right && r.sure));
        if (next < rank) {
            best = t;
            rank = next;
        }
    }
    return best ? stageRound(best, bank, study, now, random) : null;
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
    return leastSeen([...pick(false, false), ...pick(true, false)], study, 2);
}

/** The round for one stage on the map: a new topic is taught, a known one is reviewed, anything else gets another angle. */
export function stageRound(topic: TopicPack, bank: Bank | null, study: Study, now: number, random: Random = Math.random): Round {
    const state = topicState(study, topic, now);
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
