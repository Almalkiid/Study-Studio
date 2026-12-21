import { createEmptyCard, fsrs, Rating, type Card } from "ts-fsrs";

import type { CheckResult, Study, TopicState } from "./rounds";

type Concept = { unit: string; topic: string };
type Target = Concept | string;

const DAY = 86_400_000;
export const masteryPolicy = { version: 1, distinctChecks: 2, delayMs: DAY } as const;

// Keep a separate memory item for each check question, even inside one concept.
// The lesson supplies immediate remedial practice. FSRS supplies the longer intervals.
const scheduler = fsrs({ request_retention: 0.90, enable_fuzz: false, enable_short_term: false });

export interface ConceptProgress {
    state: TopicState;
    mastery: "New" | "Learning" | "Demonstrated" | "Needs review";
    reason: string;
    /** Lifetime counts of graded lesson checks. Challenges are separate evidence. */
    attempts: number;
    correct: number;
    unsure: number;
    /** Consecutive incorrect checks or challenge misses. */
    misses: number;
    /** Confident passes on distinct questions since the last error or unsure answer. */
    distinct: number;
    delayed: boolean;
    /** Earliest active FSRS review and its estimated recall, distinct from mastery. */
    dueAt: number | null;
    recall: number | null;
    /** A complementary check on a different item. Never schedules the same item as a transfer. */
    independentAt: number | null;
    /** Serve this exact item for an FSRS review. */
    reviewId: string | null;
    /** Exclude this prompt when asking for independent evidence. */
    avoidId: string | null;
    /** Lower means more urgent. An equal score keeps the existing curriculum order. */
    priority: number;
}

export const matches = (target: Target, event: { topic: string; unit?: string }) =>
    typeof target === "string" ? target === event.topic :
        target.topic === event.topic && event.unit === target.unit;

/** A skip test asks about lessons not taught yet, so a miss there is not a mistake to recheck. */
export const isSkipTest = (examId: string) => examId.startsWith("skip:");

type Evidence = Pick<CheckResult, "questionId" | "at" | "right" | "sure"> & { challenge?: boolean };

function history(study: Study, topic: Target): Evidence[] {
    const events: Evidence[] = study.results.filter((r) => matches(topic, r));
    for (const e of study.exams ?? []) {
        if (isSkipTest(e.id)) continue;
        for (const a of e.answers) {
            // Challenges have no confidence choice. A miss is evidence against
            // recall, while a correct answer cannot upgrade a check or resolve a miss.
            if (!a.right && matches(topic, a)) events.push({ at: e.at, questionId: a.id, right: false, sure: false, challenge: true });
        }
    }
    // Merged histories may contain events from different devices with equal times.
    // Let contradictory evidence win ties instead of silently clearing a miss.
    const order = (e: Evidence) => !e.right ? 2 : !e.sure ? 1 : 0;
    return events.sort((a, b) => a.at - b.at || order(a) - order(b)
        || (a.questionId < b.questionId ? -1 : a.questionId > b.questionId ? 1 : 0));
}

function schedule(events: Evidence[], now: number, ids?: Set<string>) {
    const cards = new Map<string, Card>();
    for (const event of events) {
        if (ids && !ids.has(event.questionId)) continue;
        const at = new Date(event.at);
        const card = cards.get(event.questionId) ?? createEmptyCard<Card>(at);
        const grade = !event.right ? Rating.Again : event.sure ? Rating.Good : Rating.Hard;
        cards.set(event.questionId, scheduler.next(card, at, grade).card);
    }
    let dueAt: number | null = null;
    let recall: number | null = null;
    let id: string | null = null;
    for (const [key, card] of cards) {
        const due = card.due.getTime();
        if (!Number.isFinite(due) || (dueAt !== null && due >= dueAt)) continue;
        dueAt = due;
        id = key;
        recall = scheduler.get_retrievability(card, new Date(now), false);
    }
    return { dueAt, recall, id };
}

/** Replay recorded evidence. No mutable schedule needs syncing, exporting or migrating. */
export function conceptProgress(study: Study, topic: Target, now: number, checks?: readonly string[]): ConceptProgress {
    const events = history(study, topic);
    const available = checks && new Set(checks);
    const { dueAt, recall, id } = schedule(events, now, available);
    const passed = new Set<string>();
    let first: Evidence | undefined;
    let alternative: Evidence | undefined;
    let delayed = false;
    let misses = 0;
    let attempts = 0;
    let correct = 0;
    let unsure = 0;
    let everPassed = false;
    for (const e of events) {
        if (!e.challenge) {
            attempts++;
            if (e.right) correct++;
            if (!e.sure) unsure++;
        }
        misses = e.right ? 0 : misses + 1;
        if (!e.right || !e.sure) {
            first = alternative = undefined;
            passed.clear();
            delayed = false;
            continue;
        }
        everPassed = true;
        first ??= e;
        passed.add(e.questionId);
        // A, B then A again can also qualify, but only if B and the last A
        // are separated by the full delay. Repeating A alone never qualifies.
        if (e.questionId !== first.questionId) alternative ??= e;
        const prior = e.questionId === first.questionId ? alternative : first;
        if (prior && e.at - prior.at >= masteryPolicy.delayMs) delayed = true;
    }
    const demonstrated = delayed && passed.size >= masteryPolicy.distinctChecks;
    const initialId = first?.questionId ?? null;
    const independentAt = first && !demonstrated && checks?.some((key) => key !== initialId)
        ? first.at + masteryPolicy.delayMs : null;
    const latest = events.at(-1);
    const stats = { dueAt, recall, independentAt, attempts, correct, unsure, misses, distinct: passed.size, delayed,
        reviewId: null, avoidId: null };
    if (!latest) return { ...stats, state: "new", priority: 4, mastery: "New", reason: "Start with a prediction, then test a new idea." };
    if (!latest.right || !latest.sure) {
        const weak = misses >= 2;
        const reason = weak ? "Several misses. Review two worked examples, then check again."
            : latest.challenge ? "Recheck after a miss in a challenge."
            : latest.right ? "Recheck after an unsure answer. Use another example to verify your reasoning."
            : latest.sure ? "Recheck after a miss you felt sure about."
            : "Recheck after a miss. Try another explanation.";
        // Give an unpassed weak topic a break if a different stage is unlocked.
        const priority = weak && !everPassed ? 5 : latest.sure ? 0 : latest.right ? 1.5 : 1;
        // An immediate retry uses a different item. When returning after a
        // longer break, clear the overdue item itself with the extra teaching.
        const overdue = dueAt !== null && now >= dueAt;
        return { ...stats, state: weak ? "weak" : "learning", mastery: "Needs review", reason, priority,
            reviewId: overdue ? id : null, avoidId: overdue ? null : latest.questionId };
    }
    if (dueAt !== null && now >= dueAt) {
        return { ...stats, state: "due", mastery: "Needs review", priority: 2 + (recall ?? 1), reviewId: id,
            reason: "FSRS review due. Recall this question before moving on." };
    }
    if (independentAt !== null && now >= independentAt) {
        return { ...stats, state: "due", mastery: "Learning", priority: 3.5, avoidId: initialId,
            reason: "Independent check due. Apply the idea to a different question after a day." };
    }
    const reason = demonstrated ? "Confident answers on different questions at least a day apart."
        : independentAt !== null ? "A different question after a day can confirm this concept."
        : "A second distinct question is needed to demonstrate this concept.";
    return { ...stats, state: "known", priority: Infinity, mastery: demonstrated ? "Demonstrated" : "Learning", reason };
}
