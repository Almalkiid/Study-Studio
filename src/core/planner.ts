import { studioNeedsWork, studioSummary } from "./bridges";
import { reasons, type CaseRecord } from "./cases";
import { buildGraph, type GraphNode } from "./graph";
import { masteryPolicy } from "./learning";
import type { Pack, TopicPack } from "./pack";
import { supportFor, type Study } from "./rounds";
import { dayOf } from "./score";
import { latestSnapshots, type Signal } from "./signals";
import type { Bank } from "./types";
import { isBuiltIn, type Subject } from "../subjects/course";

type Topic = { unit?: string; topic: string };
const key = (t: Topic) => JSON.stringify([t.unit, t.topic]);
export type Focus = "Balanced" | "Catch up" | "New topics";

/** Take the latest observation per source. A subsequent confident check settles
 * a prompt. An old file opened today cannot reopen a resolved prompt. */
function prompts(study: Study) {
    const passes = new Map<string, number>();
    for (const r of study.results) {
        if (r.right && r.sure) passes.set(key(r), Math.max(passes.get(key(r)) ?? -Infinity, r.at));
    }
    const rows = new Map<string, { at: number; reason: string }>();
    const add = (s: Signal, at: number, reason: string) => {
        const id = key(s);
        if (at >= (passes.get(id) ?? -Infinity) && at > (rows.get(id)?.at ?? -Infinity)) rows.set(id, { at, reason });
    };
    const latest = new Map<string, Signal>();
    for (const s of study.signals ?? []) {
        if (s.kind !== "teach" && s.kind !== "case") continue;
        const id = s.kind + key(s);
        const prior = latest.get(id);
        if (!prior || s.at > prior.at || (s.at === prior.at && s.eventId > prior.eventId)) latest.set(id, s);
    }
    for (const s of latest.values()) {
        if (s.kind === "teach" && s.rating !== "clear") add(s, s.at, "You flagged your teach-back. Explain the missing step in your own words.");
        if (s.kind === "case" && (!s.right || s.reason !== "clear")) add(s, s.at, "Follow up on your case. " + reasons[s.reason].action);
    }
    for (const s of latestSnapshots(study.signals ?? [])) {
        if (studioNeedsWork(s)) add(s, s.observedAt, (s.kind === "test" ? "Test Prep" : "Flashcard Studio") + " · " + studioSummary(s));
    }
    return rows;
}

export interface PlanStep {
    topic: TopicPack;
    reason: string;
    approach: string;
}

/** This is a voluntary practice path. It cannot unlock a map challenge, reschedule
 * a question, or award evidence. A round recomputes the live due item at launch. */
export function planFor(subject: Subject, pack: Pack, bank: Bank, study: Study, now: number, focus: Focus = "Balanced"): PlanStep[] {
    const graph = buildGraph(subject, pack, bank, study, now);
    const hints = prompts(study);
    const agenda = graph.nodes.flatMap((node) => {
        const p = node.progress;
        const hint = hints.get(key(node.lesson));
        if (focus === "New topics" && p.state !== "new") return [];
        if (focus === "Catch up" && p.state === "new" && !hint) return [];
        if ((p.state === "known" || node.skipped) && !hint) return [];
        // Keep urgent feedback, then scheduled reviews, then weak concepts and
        // ungraded prompts. Equal priorities retain the order of the course.
        const rank = Math.min(p.priority, p.reviewId ? 2 + (p.recall ?? 1) : Infinity,
            p.state === "weak" ? 3.6 : Infinity, hint ? 3.75 : Infinity);
        return [{ node, rank }];
    }).sort((a, b) => a.rank - b.rank);

    const steps = new Map<GraphNode, PlanStep>();
    const append = (node: GraphNode, before?: string) => {
        if (steps.has(node)) return;
        const { lesson: topic, progress: p } = node;
        const hint = hints.get(key(topic))?.reason;
        const { target, examples } = supportFor(p, study, topic);
        const approach = p.reviewId ? "Scheduled check" : examples ? "Two worked examples"
            : isBuiltIn(subject) ? ["Core practice", "Application", "Stretch practice"][target]
            : p.state === "new" ? "New lesson" : p.state === "learning" ? "Another example" : "Recall";
        const reason = [before && ("Build a foundation for " + before + "."), hint,
            hint && (p.state === "known" || p.state === "new") ? "" : p.reason].filter(Boolean).join(" ");
        steps.set(node, { topic, reason, approach });
    };
    for (const { node } of agenda) {
        if (steps.has(node)) continue;
        // Walk unmet prerequisites before new or repeatedly missed topics.
        // The graph has already removed cycles. Preserve urgent checks in place.
        const pending = [node];
        const visited = new Set<GraphNode>();
        while (pending.length) {
            const item = pending.pop()!;
            if (steps.has(item)) continue;
            const p = item.progress;
            if (!visited.has(item) && !p.reviewId && (p.state === "weak" || p.state === "new")) {
                visited.add(item);
                pending.push(item);
                for (const parent of [...item.parents].reverse()) {
                    const state = parent.progress.state;
                    if (state !== "known" && !parent.skipped && (focus !== "New topics" || state === "new")) pending.push(parent);
                }
                continue;
            }
            append(item, item === node ? undefined : node.lesson.topic);
        }
    }
    return [...steps.values()];
}

/** Descriptive counts from recorded lesson checks. Count a delayed return only
 * if the previous check of this exact question was at least 24 hours earlier. */
export function learningProfile(study: Study, now: number) {
    const days = new Set<number>();
    const today = dayOf(now);
    const weeks = Array.from({ length: 4 }, () => ({ checks: 0, correct: 0 }));
    const previous = new Map<string, number>();
    const first = { correct: 0, total: 0 };
    const delayed = { correct: 0, total: 0 };
    let confident = 0, confidentMisses = 0, unsureCorrect = 0;
    for (const r of [...study.results].sort((a, b) => a.at - b.at || Number(a.right) - Number(b.right))) {
        const day = dayOf(r.at);
        days.add(day);
        const week = weeks[3 - Math.floor((today - day) / 7)];
        if (week) {
            week.checks++;
            week.correct += Number(r.right);
        }
        const id = JSON.stringify([r.unit, r.topic, r.questionId]);
        const last = previous.get(id);
        const group = last === undefined ? first : r.at - last >= masteryPolicy.delayMs ? delayed : null;
        if (group) {
            group.total++;
            group.correct += Number(r.right);
        }
        previous.set(id, r.at);
        confident += Number(r.sure);
        confidentMisses += Number(r.sure && !r.right);
        unsureCorrect += Number(!r.sure && r.right);
    }
    const signals = study.signals ?? [];
    // A learner's own reflection, repeated on separate days. Avoid converting
    // one difficult session into a generalisation about a person's ability.
    const reflected = new Map<CaseRecord["reason"], Set<number>>();
    for (const s of signals) {
        if (s.kind !== "case" || s.reason === "clear") continue;
        if (!reflected.has(s.reason)) reflected.set(s.reason, new Set());
        reflected.get(s.reason)!.add(dayOf(s.at));
    }
    const repeated = [...reflected].filter(([, dates]) => dates.size >= 2)
        .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0];
    return {
        checks: study.results.length, days: days.size, weeks, first, delayed, confident, confidentMisses, unsureCorrect,
        reflection: repeated ? { ...reasons[repeated[0]], days: repeated[1].size } : undefined,
        cases: signals.filter((s) => s.kind === "case").length,
        explanations: signals.filter((s) => s.kind === "teach").length,
        snapshots: latestSnapshots(signals).length,
    };
}
