import type { Pack, TopicPack } from "./pack";
import { quotas } from "./pick";
import { conceptProgress, isSkipTest, matches, type ConceptProgress } from "./learning";
import type { ExamResult, Study } from "./rounds";
import { dayOf } from "./score";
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
    shortfall?: { available: number; required: number };
    /** Only current questions are eligible for scheduled reviews. */
    checkIds?: string[];
}

export interface NodeStatus {
    progress?: ConceptProgress;
    passed: boolean;
    /** 0–3 for a stage: passed, passed on the first try, passed its review three days later */
    stars: number;
    /** A passed stage whose review is due */
    due: boolean;
    needsReview: boolean;
    weak: boolean;
    unlocked: boolean;
    /** The next stop to play */
    current: boolean;
    /** A stage passed only by its unit's skip test, so its lesson was never taken */
    skipped: boolean;
    /** For a passed boss: its gold test is won, ready to take, or opens on a later day */
    gold: "won" | "ready" | "later" | null;
}

/** A stable game reward, independent of the new memory schedule. */
const THIRD_STAR_AFTER = 3 * 86_400_000;
/** Questions and the share right needed to pass */
const EXAMS = { boss: { size: 5, pass: 0.8 }, tower: { size: 20, pass: 0.8 }, smallTower: { size: 10, pass: 0.8 }, castle: { size: 100, pass: 0.75 } };
const unitNumber = (unit: string) => Number(/^Study Unit (\d+)/.exec(unit)?.[1] ?? 0);
type Random = () => number;

/** The whole path, built from the question bank: what can be played comes from the card packs. */
export function buildMap(bank: Bank, pack: Pack, includeCastle = true): MapNode[] {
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
                const checkIds = inWorld.filter((q) => q.unit === unit && q.topic === name).map((q) => q.id);
                add({ id: `stage:${unit}\n${name}`, kind: "stage", unit, topic, topicName: name, playable: topic !== null, checkIds });
            }
            add({ id: `boss:${unit}`, kind: "boss", unit, topic: null, topicName: null, playable: topics.every((t) => cards.has(`${unit}\n${t}`)) });
        }
        // A tower opens once every area of its world can be played, and the castle once every tower can
        const whole = nodes.filter((n) => n.world === world && n.kind === "boss").every((n) => n.playable);
        add({ id: `tower:${section.name}`, kind: "tower", unit: null, topic: null, topicName: null, playable: whole });
        const allTowers = nodes.filter((n) => n.kind === "tower").every((n) => n.playable);
        if (includeCastle && world === worlds.length - 1) add({ id: "castle", kind: "castle", unit: null, topic: null, topicName: null, playable: allTowers });
    });
    for (const node of nodes) {
        if (node.kind === "stage" || !node.playable) continue;
        const { available, required, ready } = examAvailability(node, bank);
        if (!ready) {
            node.shortfall = { available, required };
            node.playable = false;
        }
    }
    return nodes;
}

const exams = (study: Study) => study.exams ?? [];

/** The size and pass mark of a boss, tower or castle. Without the bank a tower counts as full size: both pass at 80%. */
const rule = (id: string, bank: Bank | null) => {
    if (id.startsWith("boss:") || unitTestKind(id)) return EXAMS.boss;
    if (id === "castle") return EXAMS.castle;
    const section = id.slice("tower:".length);
    const units = bank === null ? 3 : new Set(bank.questions.filter((q) => q.section === section).map((q) => q.unit)).size;
    return units <= 2 ? EXAMS.smallTower : EXAMS.tower;
};

/** A sitting passes when its share right reaches the boss, tower or castle mark. */
export const examPasses = (result: ExamResult) =>
    result.answers.length > 0 && result.answers.filter((a) => a.right).length / result.answers.length >= rule(result.id, null).pass - 1e-9;

/** Two more sittings of a unit's questions, marked only at the end: one skips its lessons, one turns a passed boss gold. */
export type UnitTest = "skip" | "gold";
export const unitTestKind = (id: string): UnitTest | null => isSkipTest(id) ? "skip" : id.startsWith("gold:") ? "gold" : null;
export const unitTest = (kind: UnitTest, boss: MapNode): MapNode => ({ ...boss, id: `${kind}:${boss.unit}` });

/** Units passed with a skip test */
export const skippedUnits = (study: Study) =>
    new Set(exams(study).filter((e) => isSkipTest(e.id) && examPasses(e)).map((e) => e.id.slice("skip:".length)));

const satToday = (study: Study, id: string, now: number) => exams(study).some((e) => e.id === id && dayOf(e.at) === dayOf(now));

/** The skip test for a unit with no work in it yet, once a day. */
export function skipTest(nodes: MapNode[], status: Map<string, NodeStatus>, study: Study, unit: string, now: number): MapNode | null {
    const boss = nodes.find((n) => n.kind === "boss" && n.unit === unit);
    if (!boss?.playable || status.get(boss.id)!.passed) return null;
    const fresh = nodes.every((n) => n.kind !== "stage" || n.unit !== unit || (status.get(n.id)!.progress?.state ?? "new") === "new");
    const test = unitTest("skip", boss);
    return fresh && !satToday(study, test.id, now) ? test : null;
}

/** The gold test opens the day after the unit is passed, because remembering later is the point. Once a day. */
function goldState(boss: MapNode, sittings: ExamResult[], study: Study, now: number): NodeStatus["gold"] {
    if (!boss.playable || sittings.length === 0) return null;
    const { id } = unitTest("gold", boss);
    if (exams(study).some((e) => e.id === id && examPasses(e))) return "won";
    const passedOn = Math.min(...sittings.map((e) => dayOf(e.at)));
    return dayOf(now) > passedOn && !satToday(study, id, now) ? "ready" : "later";
}

/** Where every stop stands: passed, stars, due, and whether it is open. */
export function statusOf(nodes: MapNode[], study: Study, now: number): Map<string, NodeStatus> {
    const out = new Map<string, NodeStatus>();
    let open = true;
    let best: NodeStatus | undefined;
    let rank = Infinity;
    let deferred = false;
    const skips = skippedUnits(study);
    for (const n of nodes) {
        let gold: NodeStatus["gold"] = null;
        let skipped = false;
        let passed = false;
        let stars = 0;
        const topic = n.topic;
        const progress = topic ? conceptProgress(study, topic, now, n.checkIds) : undefined;
        const state = progress?.state ?? "new";
        if (n.kind === "stage" && topic) {
            const own = study.results.filter((r) => matches(topic, r));
            const first = own.find((r) => r.right && r.sure);
            if (first) {
                passed = true;
                const later = own.some((r) => r.right && r.sure && r.at - first.at >= THIRD_STAR_AFTER);
                stars = 1 + Number(own[0] === first) + Number(later);
            } else if (skips.has(n.unit!)) passed = skipped = true;
        } else if (n.kind !== "stage") {
            const sittings = exams(study).filter((e) => (e.id === n.id || (n.kind === "boss" && e.id === `skip:${n.unit}`)) && examPasses(e));
            passed = sittings.length > 0;
            if (n.kind === "boss") gold = goldState(n, sittings, study, now);
            if (deferred) open = false;
        }
        // Direct practice via Concepts or Test Prep must leave an accessible review,
        // even when the original path has not yet reached this stage.
        const unlocked = n.playable && (open || passed || (progress !== undefined && state !== "new"));
        const needsReview = state === "learning" || state === "weak";
        const status = { progress, passed, stars, due: state === "due", needsReview, weak: state === "weak", unlocked, current: false, skipped, gold };
        out.set(n.id, status);
        if (unlocked && (n.kind === "stage" ? !skipped || state !== "new" : !passed)) {
            const next = progress?.priority ?? 4;
            if (next < rank) {
                best = status;
                rank = next;
            }
        }
        // After two misses allow another stage in this unit, but require a pass before the boss.
        if (n.playable && !passed) {
            if (state === "weak") deferred = true;
            else open = false;
        }
    }
    if (best) best.current = true;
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

/** Count and draw from the same pool, including for older imports with repeated IDs or sections. */
function examPool(node: MapNode, bank: Bank) {
    const sections = new Map<string, number>();
    for (const section of bank.sections) {
        if (Number.isFinite(section.weight) && section.weight > 0) sections.set(section.name, section.weight);
    }
    const seen = new Set<string>();
    const questions = bank.questions.filter((q) => {
        if (node.kind === "stage") return false;
        if (node.kind === "castle" ? !sections.has(q.section) : q.section !== node.worldName) return false;
        if (node.kind === "boss" && q.unit !== node.unit) return false;
        const id = typeof q.id === "string" ? q.id.trim() : "";
        if (!id || seen.has(id)) return false;
        if (!Array.isArray(q.options) || q.options.length < 2 || !Number.isInteger(q.answer) || typeof q.options[q.answer] !== "string") return false;
        seen.add(id);
        return true;
    });
    return { questions, sections, required: rule(node.id, bank).size };
}

export function examAvailability(node: MapNode, bank: Bank) {
    const { questions, required } = examPool(node, bank);
    return { available: questions.length, required, ready: questions.length >= required };
}

/** A complete sitting or an empty array if this bank cannot supply enough distinct questions. */
export function pickExam(bank: Bank, node: MapNode, study: Study, random: Random = Math.random): Question[] {
    const { questions, sections, required } = examPool(node, bank);
    if (questions.length < required) return [];
    const uses = new Map<string, number>();
    const use = (id: string) => uses.set(id, (uses.get(id) ?? 0) + 1);
    study.results.forEach((r) => use(r.questionId));
    exams(study).forEach((e) => e.answers.forEach((a) => use(a.id)));
    const byTopic = (qs: Question[]) => [...new Set(qs.map((q) => q.topic))].map((t) => qs.filter((q) => q.topic === t));

    if (node.kind === "castle") {
        const groups = [...sections.keys()].map((name) => questions.filter((q) => q.section === name));
        const counts = quotas([...sections.values()], groups.map((s) => s.length), required, random);
        const picked = groups.flatMap((qs, i) => mixed(byTopic(qs), counts[i], uses, random));
        return picked.length === required ? shuffle(picked, random) : [];
    }
    return mixed(byTopic(questions), required, uses, random);
}

export const finishExam = (study: Study, result: ExamResult): Study => ({ ...study, exams: [...exams(study), result] });

/** Topics missed in a sitting, most missed first */
export function missedTopics(result: ExamResult): string[] {
    const count = new Map<string, number>();
    for (const a of result.answers) if (!a.right) count.set(a.topic, (count.get(a.topic) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export const examRule = (node: MapNode, bank: Bank) => rule(node.id, bank);
