import { scenarioFor } from "./cases";
import type { Scenario } from "./case-library";
import { isSkipTest } from "./learning";
import type { MapNode, NodeStatus } from "./map";
import type { Pack, TopicPack } from "./pack";
import { type Round, stageRound, type Study } from "./rounds";
import { dayOf, openMistakes } from "./score";
import type { Attempt, Bank } from "./types";
import type { Subject } from "../subjects/course";

/** Rest days in hand at most, study days that earn one back, and the terms for earning back a lost count */
export const REST = { most: 2, every: 5, worth: 3, answers: 3, window: 3 } as const;
export const FIX_SIZE = 5;

export interface StudyDays {
    /** Days studied, kept going across rest days */
    days: number;
    rests: number;
    /** A count that ended a few days ago, and how many more answers today bring it back */
    earnBack: { days: number; left: number } | null;
}

/** Worked out from the answers alone, so two devices that merge always agree. Today is never a missed day. */
export function studyDays(study: Study, now: number): StudyDays {
    const today = dayOf(now);
    const answers = new Map<number, number>();
    const add = (at: number, count: number) => {
        const day = dayOf(at);
        if (count > 0 && day <= today) answers.set(day, (answers.get(day) ?? 0) + count);
    };
    for (const r of study.results) add(r.at, 1);
    for (const e of study.exams ?? []) add(e.at, e.answers.length);

    let days = 0;
    let rests: number = REST.most;
    let toward = 0;
    let lost: { days: number; until: number } | null = null;
    let last: number | null = null;
    /** Every day after the last study day and before this one was missed. */
    const missUntil = (day: number) => {
        if (last === null) return;
        const missed = day - last - 1;
        if (missed <= 0) return;
        const covered = Math.min(rests, missed);
        rests -= covered;
        if (missed === covered) return;
        lost = days >= REST.worth ? { days, until: last + covered + 1 + REST.window } : null;
        days = 0;
        rests = REST.most;
        toward = 0;
    };
    for (const [day, count] of [...answers].sort((a, b) => a[0] - b[0])) {
        missUntil(day);
        days++;
        const back = lost as { days: number; until: number } | null;
        if (back && day <= back.until && count >= REST.answers) {
            days += back.days;
            lost = null;
        }
        if (rests < REST.most && ++toward === REST.every) {
            rests++;
            toward = 0;
        }
        last = day;
    }
    missUntil(today);
    const back = lost as { days: number; until: number } | null;
    return { days, rests, earnBack: back && today <= back.until
        ? { days: back.days, left: REST.answers - (answers.get(today) ?? 0) } : null };
}

/** Lesson checks as they are, and exam misses. An exam has no confidence choice, so a right answer there closes nothing. */
function attempts(study: Study): Attempt[] {
    const out = study.results.map((r) => ({ id: r.questionId, at: r.at, chosen: 0, right: r.right, sure: r.sure }));
    for (const e of study.exams ?? []) {
        if (isSkipTest(e.id)) continue;
        for (const a of e.answers) if (!a.right) out.push({ id: a.id, at: e.at, chosen: 0, right: false, sure: false });
    }
    return out.sort((a, b) => a.at - b.at);
}

/** Each unit's mistakes from an earlier day, oldest first, each as a question with no cards. */
export function fixRounds(pack: Pack, bank: Bank, study: Study, now: number): Map<string, Round[]> {
    const all = attempts(study);
    const today = new Set(all.filter((a) => dayOf(a.at) === dayOf(now)).map((a) => a.id));
    const questions = new Map(bank.questions.map((q) => [q.id, q]));
    const topics = new Map(pack.topics.map((t) => [JSON.stringify([t.unit, t.topic]), t]));
    const out = new Map<string, Round[]>();
    for (const id of openMistakes(all, now)) {
        const question = questions.get(id);
        const topic = question && topics.get(JSON.stringify([question.unit, question.topic]));
        if (!topic || today.has(id)) continue;
        const own = out.get(topic.unit) ?? [];
        if (own.length < FIX_SIZE) out.set(topic.unit, [...own, { topic, mode: "review", cards: [], question }]);
    }
    return out;
}

/** How many of these questions still have a mistake to close. No day is left out, so today's answers count too. */
export function stillOpen(study: Study, ids: string[]): number {
    const open = new Set(openMistakes(attempts(study), Infinity));
    return ids.filter((id) => open.has(id)).length;
}

/** Any answer today, in a lesson or an exam */
export const answeredToday = (study: Study, now: number) =>
    [...study.results, ...(study.exams ?? [])].some((r) => dayOf(r.at) === dayOf(now));

/** The unit's case to try next. Topics without a saved reflection come first, in map order. */
export function caseStop(subject: Subject, nodes: MapNode[], status: Map<string, NodeStatus>, study: Study, unit: string):
    { topic: TopicPack; item: Scenario; done: boolean } | null {
    const cases = nodes.flatMap((n) => {
        const item = n.kind === "stage" && n.unit === unit && n.topic && status.get(n.id)?.passed ? scenarioFor(subject, n.topic) : undefined;
        if (!item) return [];
        const topic = n.topic!;
        const done = (study.signals ?? []).some((s) => s.kind === "case" && s.unit === unit && s.topic === topic.topic && s.caseId === item.id);
        return [{ topic, item, done }];
    });
    return cases.find((c) => !c.done) ?? cases[0] ?? null;
}

/** About one minute: a question on something already met, or the first two cards of the next topic and its question. */
export function quickRound(nodes: MapNode[], status: Map<string, NodeStatus>, bank: Bank, study: Study, now: number,
    random: () => number = Math.random): Round | null {
    const stages = nodes.filter((n) => n.kind === "stage" && n.topic && status.get(n.id)?.unlocked);
    const passed = stages.filter((n) => status.get(n.id)!.passed && !status.get(n.id)!.skipped);
    const lastAt = (n: MapNode) => study.results.reduce((at, r) =>
        r.topic === n.topicName && r.unit === n.unit ? Math.max(at, r.at) : at, -Infinity);
    const oldest = passed.reduce<MapNode | undefined>((a, b) => a && lastAt(a) <= lastAt(b) ? a : b, undefined);
    const node = passed.find((n) => status.get(n.id)!.due) ?? oldest ?? stages.find((n) => !status.get(n.id)!.skipped);
    if (!node) return null;
    const round = stageRound(node.topic!, bank, study, now, random);
    return round.question ? { ...round, cards: round.mode === "new" ? round.cards.slice(0, 2) : [] } : null;
}
