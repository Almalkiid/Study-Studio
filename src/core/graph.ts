import { foundationIds, lessonId } from "./foundations";
import { conceptProgress, type ConceptProgress } from "./learning";
import { skippedUnits } from "./map";
import type { Pack, TopicPack } from "./pack";
import type { Study } from "./rounds";
import type { Bank } from "./types";
import type { Subject } from "../subjects/course";

type Topic = Pick<TopicPack, "unit" | "topic">;
const key = (t: Topic) => JSON.stringify([t.unit, t.topic]);

export interface GraphNode {
    lesson: TopicPack;
    progress: ConceptProgress;
    /** Its unit was passed with a skip test and the lesson was never taken, so nothing suggests it. */
    skipped: boolean;
    parents: GraphNode[];
    children: GraphNode[];
    custom: Set<GraphNode>;
    conflicts: GraphNode[];
}

/** Iterative traversal also handles long dependency chains in imported packs. */
function ancestors(node: GraphNode) {
    const seen = new Set(node.parents);
    for (const n of seen) for (const p of n.parents) seen.add(p);
    return seen;
}

export function linkProblem(node: GraphNode, parent: GraphNode) {
    if (node === parent) return "A topic cannot be its own prerequisite.";
    if (node.parents.includes(parent)) return "These topics are already linked.";
    if (ancestors(parent).has(node)) return "This link would create a cycle. The prerequisite already depends on this topic.";
}

function connect(node: GraphNode, parent: GraphNode) {
    node.parents.push(parent);
    parent.children.push(node);
}

/** Misses and pending reviews take priority over unknown foundations. A confident
 * pass awaiting delayed evidence should not trigger another immediate attempt. */
function weakest(node: GraphNode) {
    let best: GraphNode | undefined;
    let rank = Infinity;
    for (const n of ancestors(node)) {
        const p = n.progress;
        if (p.state === "known" || n.skipped) continue;
        const next = p.misses ? -p.misses : p.priority;
        if (next < rank) {
            best = n;
            rank = next;
        }
    }
    return best;
}

/** A course snapshot, shared by the graph and the study planner. No reading-order
 * guesses. Only nodes with both a playable lesson and a check can be linked. */
export function buildGraph(subject: Subject, pack: Pack, bank: Bank, study: Study, now: number,
    progressByLesson?: ReadonlyMap<TopicPack, ConceptProgress>) {
    const checks = new Map<string, string[]>();
    const sections = new Set(bank.sections.map((s) => s.name));
    for (const q of bank.questions) {
        if (!sections.has(q.section)) continue;
        const id = key(q);
        if (!checks.has(id)) checks.set(id, []);
        checks.get(id)!.push(q.id);
    }
    const byTopic = new Map<string, GraphNode>();
    const byId = new Map<string, GraphNode>();
    const skips = skippedUnits(study);
    for (const lesson of pack.topics) {
        const ids = checks.get(key(lesson));
        if (!ids) continue;
        const progress = progressByLesson?.get(lesson) ?? conceptProgress(study, lesson, now, ids);
        const node: GraphNode = { lesson, progress, skipped: progress.state === "new" && skips.has(lesson.unit), parents: [], children: [], custom: new Set(), conflicts: [] };
        byTopic.set(key(lesson), node);
        byId.set(lessonId(lesson), node);
    }
    const nodes = [...byTopic.values()];
    for (const node of nodes) {
        for (const id of foundationIds(subject, node.lesson)) {
            const parent = byId.get(id);
            if (parent && !linkProblem(node, parent)) connect(node, parent);
        }
    }

    // Concurrent edits may each be valid alone but form a cycle together.
    // Resolve removals before connecting the remaining links in a stable order.
    const links = (study.signals ?? []).filter((s) => s.kind === "link")
        .sort((a, b) => a.at - b.at || (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0));
    const active = new Map<string, [GraphNode, GraphNode]>();
    for (const link of links) {
        const node = byTopic.get(key(link));
        const parent = byTopic.get(JSON.stringify([link.prerequisiteUnit, link.prerequisiteTopic]));
        if (!node || !parent || node === parent || node.parents.includes(parent)) continue;
        const id = JSON.stringify([key(node.lesson), key(parent.lesson)]);
        active.delete(id);
        if (link.active) active.set(id, [node, parent]);
    }
    for (const [node, parent] of active.values()) {
        if (linkProblem(node, parent)) node.conflicts.push(parent);
        else {
            connect(node, parent);
            node.custom.add(parent);
        }
    }
    return {
        nodes,
        foundation(topic: Topic) {
            const node = byTopic.get(key(topic));
            return node && weakest(node);
        },
    };
}

export function weakFoundation(subject: Subject, pack: Pack, bank: Bank, study: Study, topic: TopicPack, now: number) {
    return buildGraph(subject, pack, bank, study, now).foundation(topic)?.lesson;
}
