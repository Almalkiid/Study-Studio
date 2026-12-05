import type { Pack, TopicPack } from "./pack";
import { quotas } from "./pick";
import { type ExamResult, type Study, topicState } from "./rounds";
import type { Bank, Question } from "./types";

export type NodeKind = "stage" | "boss" | "tower" | "castle";

/** One stop on the path. Worlds are the bank's sections, areas its units, and stages its topics. */
export interface MapNode {
    id: string;
    kind: NodeKind;
    /** Index of the world (section). The castle sits at the end of the last world. */
    world: number;
    worldName: string;
    /** The unit for a stage or boss */
    unit: string | null;
    /** The topic's cards, for a stage that has them */
    topic: TopicPack | null;
    topicName: string | null;
    /** Its number on the path, counted from 1 in each world */
    number: number;
    /** False while cards are missing: for a stage its own, for a boss its unit's, for a tower its world's, for the castle any. It does not block the path. */
    playable: boolean;
}

export interface NodeStatus {
    passed: boolean;
    /** 0–3 for a stage: passed, passed on the first try, passed its review three days later */
    stars: number;
    /** A passed stage whose review is due */
    due: boolean;
    unlocked: boolean;
    /** The next stop to play */
    current: boolean;
}

const REVIEW_AFTER = 3 * 86_400_000;
/** Questions and the share right needed to pass */
const EXAMS = { boss: { size: 5, pass: 0.8 }, tower: { size: 20, pass: 0.8 }, smallTower: { size: 10, pass: 0.8 }, castle: { size: 100, pass: 0.75 } };
const unitNumber = (unit: string) => Number(/^Study Unit (\d+)/.exec(unit)?.[1] ?? 0);
type Random = () => number;

/** The whole path, built from the question bank: what can be played comes from the card packs. */
export function buildMap(bank: Bank, pack: Pack): MapNode[] {
    const cards = new Map(pack.topics.map((t) => [`${t.unit}\n${t.topic}`, t]));
    const nodes: MapNode[] = [];
    const worlds = bank.sections.filter((s) => bank.questions.some((q) => q.section === s.name));
    worlds.forEach((section, world) => {
        let number = 0;
        const add = (n: Omit<MapNode, "world" | "worldName" | "number">) => nodes.push({ ...n, world, worldName: section.name, number: ++number });
        const inWorld = bank.questions.filter((q) => q.section === section.name);
        const units = [...new Set(inWorld.map((q) => q.unit))].sort((a, b) => unitNumber(a) - unitNumber(b));
        for (const unit of units) {
            const topics = [...new Set(inWorld.filter((q) => q.unit === unit).map((q) => q.topic))];
            for (const name of topics) {
                const topic = cards.get(`${unit}\n${name}`) ?? null;
                add({ id: `stage:${unit}\n${name}`, kind: "stage", unit, topic, topicName: name, playable: topic !== null });
            }
            add({ id: `boss:${unit}`, kind: "boss", unit, topic: null, topicName: null, playable: topics.every((t) => cards.has(`${unit}\n${t}`)) });
        }
        // A tower opens once every area of its world can be played, and the castle once every tower can
        const whole = nodes.filter((n) => n.world === world && n.kind === "boss").every((n) => n.playable);
        add({ id: `tower:${section.name}`, kind: "tower", unit: null, topic: null, topicName: null, playable: whole });
        const allTowers = nodes.filter((n) => n.kind === "tower").every((n) => n.playable);
        if (world === worlds.length - 1) add({ id: "castle", kind: "castle", unit: null, topic: null, topicName: null, playable: allTowers });
    });
    return nodes;
}

const exams = (study: Study) => study.exams ?? [];

/** The size and pass mark of a boss, tower or castle. Without the bank a tower counts as full size: both pass at 80%. */
const rule = (id: string, bank: Bank | null) => {
    if (id.startsWith("boss:")) return EXAMS.boss;
    if (id === "castle") return EXAMS.castle;
    const section = id.slice("tower:".length);
    const units = bank === null ? 3 : new Set(bank.questions.filter((q) => q.section === section).map((q) => q.unit)).size;
    return units <= 2 ? EXAMS.smallTower : EXAMS.tower;
};

/** A sitting passes when its share right reaches the boss, tower or castle mark. */
export const examPasses = (result: ExamResult) =>
    result.answers.length > 0 && result.answers.filter((a) => a.right).length / result.answers.length >= rule(result.id, null).pass - 1e-9;

/** Where every stop stands: passed, stars, due, and whether it is open. */
export function statusOf(nodes: MapNode[], study: Study, now: number): Map<string, NodeStatus> {
    const out = new Map<string, NodeStatus>();
    let open = true;
    let currentFound = false;
    for (const n of nodes) {
        let passed = false;
        let stars = 0;
        let due = false;
        if (n.kind === "stage") {
            const own = study.results.filter((r) => r.topic === n.topicName);
            const firstPass = own.find((r) => r.right && r.sure);
            passed = firstPass !== undefined;
            if (passed) {
                stars = 1 + (own[0] === firstPass ? 1 : 0) + (own.some((r) => r.right && r.sure && r.at - firstPass!.at >= REVIEW_AFTER) ? 1 : 0);
                due = topicState(study, n.topicName!, now) === "due";
            }
        } else {
            passed = exams(study).some((e) => e.id === n.id && examPasses(e));
        }
        const unlocked = open && n.playable;
        const current = unlocked && !passed && !currentFound;
        if (current) currentFound = true;
        out.set(n.id, { passed, stars, due, unlocked, current });
        if (n.playable && !passed) open = false;
    }
    return out;
}

function shuffle<T>(items: T[], random: Random): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/** Takes `count` questions, least used first, turn by turn across the groups so every topic is mixed in. */
function mixed(groups: Question[][], count: number, uses: Map<string, number>, random: Random): Question[] {
    const queues = shuffle(groups, random).map((g) => shuffle(g, random).sort((a, b) => (uses.get(a.id) ?? 0) - (uses.get(b.id) ?? 0)));
    const out: Question[] = [];
    while (out.length < count && queues.some((q) => q.length > 0)) {
        const fewest = Math.min(...queues.filter((q) => q.length > 0).map((q) => uses.get(q[0].id) ?? 0));
        for (const queue of queues) {
            if (out.length < count && queue.length > 0 && (uses.get(queue[0].id) ?? 0) === fewest) out.push(queue.shift()!);
        }
    }
    return shuffle(out, random);
}

/** The questions for a boss (its unit), a tower (its world) or the castle (the whole exam, weighted by section). */
export function pickExam(bank: Bank, node: MapNode, study: Study, random: Random = Math.random): Question[] {
    const uses = new Map<string, number>();
    const use = (id: string) => uses.set(id, (uses.get(id) ?? 0) + 1);
    study.results.forEach((r) => use(r.questionId));
    exams(study).forEach((e) => e.answers.forEach((a) => use(a.id)));
    const byTopic = (qs: Question[]) => [...new Set(qs.map((q) => q.topic))].map((t) => qs.filter((q) => q.topic === t));

    if (node.kind === "castle") {
        const sections = bank.sections.map((s) => bank.questions.filter((q) => q.section === s.name));
        const counts = quotas(bank.sections.map((s) => s.weight), sections.map((s) => s.length), EXAMS.castle.size, random);
        return shuffle(sections.flatMap((qs, i) => mixed(byTopic(qs), counts[i], uses, random)), random);
    }
    const pool = node.kind === "boss" ? bank.questions.filter((q) => q.unit === node.unit) : bank.questions.filter((q) => q.section === node.worldName);
    return mixed(byTopic(pool), rule(node.id, bank).size, uses, random);
}

export const finishExam = (study: Study, result: ExamResult): Study => ({ ...study, exams: [...exams(study), result] });

/** Topics missed in a sitting, most missed first */
export function missedTopics(result: ExamResult): string[] {
    const count = new Map<string, number>();
    for (const a of result.answers) if (!a.right) count.set(a.topic, (count.get(a.topic) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export const examRule = (node: MapNode, bank: Bank) => rule(node.id, bank);
