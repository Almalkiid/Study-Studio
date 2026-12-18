import { describe, expect, it } from "vitest";

import { buildMap, examPasses, finishExam, pickExam, statusOf, type MapNode } from "../src/core/map";
import type { Card, Pack } from "../src/core/pack";
import { emptyStudy, finishRound, nextRound, resolveUnits, stageRound, type Study } from "../src/core/rounds";
import type { Bank, Question } from "../src/core/types";

const DAY = 86_400_000;
const NOON = new Date(2026, 11, 5, 12).getTime();
const U1 = "Study Unit 1: One";
const U2 = "Study Unit 2: Two";
const U3 = "Study Unit 3: Three";
const q = (section: string, unit: string, topic: string, i: number): Question => ({
    id: `${topic}-${i}`, section, unit, topic, text: `${topic} ${i}?`, options: ["A", "B"], answer: 0, explanation: ".",
});
const many = (section: string, unit: string, topic: string) => Array.from({ length: 8 }, (_, i) => q(section, unit, topic, i));
const bank: Bank = {
    name: "CIA Part 2",
    sections: [{ name: "Alpha", weight: 3 }, { name: "Beta", weight: 1 }],
    questions: [...many("Alpha", U1, "T1"), ...many("Alpha", U1, "T2"), ...many("Alpha", U2, "T3"), ...many("Beta", U3, "T4")],
};
const cards = (p: string): Card[] => [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({
    id: `${p}${i}`, kind: [1, 2, 5, 6].includes(i) ? "explain" : "pick", prompt: "?", choices: ["A", "B"], answer: 0, why: ".",
    angle: i > 4 ? true : undefined,
}));
const pack: Pack = { subject: "CIA Part 2", topics: ["T1", "T2"].map((topic) => ({ unit: U1, topic, cards: cards(topic) })) };
const nodes = buildMap(bank, pack);
const node = (id: string) => nodes.find((n) => n.id === id)!;
const random = () => 0;

/** Plays a stage's round with the check answered as given. */
function play(study: Study, id: string, right: boolean, sure: boolean, at: number): Study {
    const round = stageRound(node(id).topic!, bank, study, at, random);
    return finishRound(study, round, { topic: round.topic.topic, questionId: round.question!.id, right, sure, at });
}
/** Takes an exam with every answer right or wrong. */
function exam(study: Study, id: string, right: boolean, at: number): Study {
    const questions = pickExam(bank, node(id), study, random);
    return finishExam(study, { id, at, answers: questions.map((x) => ({ id: x.id, topic: x.topic, unit: x.unit, right })) });
}

describe("building the map from the question bank", () => {
    it("makes a world per section, a stage per topic, a boss after each unit, a tower after each world and a castle at the end", () => {
        expect(nodes.map((n: MapNode) => `${n.world}:${n.kind}:${n.number}`)).toEqual([
            "0:stage:1", "0:stage:2", "0:boss:3", "0:stage:4", "0:boss:5", "0:tower:6",
            "1:stage:1", "1:boss:2", "1:tower:3", "1:castle:4",
        ]);
    });
    it("marks what can be played: stages with cards and bosses of units with cards; a tower needs its whole world, the castle every world", () => {
        expect(nodes.filter((n) => n.playable).map((n) => n.id)).toEqual([`stage:${U1}\nT1`, `stage:${U1}\nT2`, `boss:${U1}`]);
        const full: Pack = { ...pack, topics: [...pack.topics, { unit: U2, topic: "T3", cards: cards("T3") }] };
        expect(buildMap(bank, full).filter((n) => n.playable).map((n) => n.id)).toContain("tower:Alpha");
        expect(buildMap(bank, full).find((n) => n.id === "castle")?.playable).toBe(false);
    });
});

describe("walking the path", () => {
    it("opens only the first stage at the start", () => {
        const s = statusOf(nodes, emptyStudy(), NOON);
        expect(s.get(`stage:${U1}\nT1`)).toMatchObject({ unlocked: true, current: true, passed: false });
        expect(s.get(`stage:${U1}\nT2`)?.unlocked).toBe(false);
    });
    it("opens the next stage once this one is passed with a right and sure answer", () => {
        const study = play(emptyStudy(), `stage:${U1}\nT1`, true, true, NOON);
        expect(statusOf(nodes, study, NOON).get(`stage:${U1}\nT2`)).toMatchObject({ unlocked: true, current: true });
    });
    it("keeps a stage closed after an unsure answer, so it has to be mastered", () => {
        const study = play(emptyStudy(), `stage:${U1}\nT1`, true, false, NOON);
        expect(statusOf(nodes, study, NOON).get(`stage:${U1}\nT2`)?.unlocked).toBe(false);
    });
    it("skips what cannot be played yet, and has nothing current once everything playable is passed", () => {
        let study = play(emptyStudy(), `stage:${U1}\nT1`, true, true, NOON);
        study = play(study, `stage:${U1}\nT2`, true, true, NOON + 1);
        expect(statusOf(nodes, study, NOON).get(`boss:${U1}`)?.current).toBe(true);
        study = exam(study, `boss:${U1}`, true, NOON + 2);
        expect([...statusOf(nodes, study, NOON).values()].some((st) => st.current)).toBe(false);
    });
    it("keeps a failed boss unlocked but prioritises its missed topics", () => {
        let study = play(emptyStudy(), `stage:${U1}\nT1`, true, true, NOON);
        study = play(study, `stage:${U1}\nT2`, true, true, NOON + 1);
        study = exam(study, `boss:${U1}`, false, NOON + 2);
        expect(statusOf(nodes, study, NOON).get(`boss:${U1}`)).toMatchObject({ current: false, unlocked: true, passed: false });
        expect([ ...statusOf(nodes, study, NOON).values() ].filter((s) => s.current && s.needsReview)).toHaveLength(1);
    });
});

describe("stars", () => {
    it("gives two stars for a first-try pass, one after a miss, and a third for passing its review three days later", () => {
        let study = play(emptyStudy(), `stage:${U1}\nT1`, true, true, NOON);
        study = play(study, `stage:${U1}\nT2`, false, true, NOON + 1);
        study = play(study, `stage:${U1}\nT2`, true, true, NOON + 2);
        let s = statusOf(nodes, study, NOON + 3);
        expect([s.get(`stage:${U1}\nT1`)?.stars, s.get(`stage:${U1}\nT2`)?.stars]).toEqual([2, 1]);
        study = play(study, `stage:${U1}\nT1`, true, true, NOON + 3 * DAY);
        s = statusOf(nodes, study, NOON + 3 * DAY);
        expect(s.get(`stage:${U1}\nT1`)?.stars).toBe(3);
    });
    it("makes a stage glow when its review is due", () => {
        const study = play(emptyStudy(), `stage:${U1}\nT1`, true, true, NOON);
        expect(statusOf(nodes, study, NOON + 3 * DAY).get(`stage:${U1}\nT1`)?.due).toBe(true);
    });
});

describe("bosses, towers and the castle", () => {
    it("gives a boss 5 questions from its unit, and different ones on the next try", () => {
        const first = pickExam(bank, node(`boss:${U1}`), emptyStudy(), random);
        expect(first.length).toBe(5);
        expect(first.every((x) => x.unit === U1)).toBe(true);
        const study = finishExam(emptyStudy(), { id: `boss:${U1}`, at: NOON, answers: first.map((x) => ({ id: x.id, topic: x.topic, right: false })) });
        const again = pickExam(bank, node(`boss:${U1}`), study, random);
        expect(again.some((x) => first.some((f) => f.id === x.id))).toBe(false);
    });
    it("mixes the boss across the unit's topics", () => {
        expect(new Set(pickExam(bank, node(`boss:${U1}`), emptyStudy(), random).map((x) => x.topic))).toEqual(new Set(["T1", "T2"]));
    });
    it("gives a tower 20 questions from its world, or 10 for a world of one or two units", () => {
        expect(pickExam(bank, node("tower:Alpha"), emptyStudy(), random).length).toBe(10);
    });
    it("declines a shortened castle", () => {
        const castle = pickExam(bank, node("castle"), emptyStudy(), random);
        expect(castle).toEqual([]);
    });
    it("passes a boss at 4 of 5 and the castle at 75%", () => {
        const result = (id: string, right: number, total: number) =>
            ({ id, at: 0, answers: Array.from({ length: total }, (_, i) => ({ id: `${i}`, topic: "T1", right: i < right })) });
        expect([examPasses(result(`boss:${U1}`, 4, 5)), examPasses(result(`boss:${U1}`, 3, 5))]).toEqual([true, false]);
        expect([examPasses(result("castle", 75, 100)), examPasses(result("castle", 74, 100))]).toEqual([true, false]);
    });
});

describe("replaying a stage", () => {
    it("gives a known stage a review of two question cards", () => {
        const study = play(emptyStudy(), `stage:${U1}\nT1`, true, true, NOON);
        const round = stageRound(node(`stage:${U1}\nT1`).topic!, bank, study, NOON + 1, random);
        expect([round.mode, round.cards.length]).toEqual(["review", 2]);
    });
});

describe("one recommendation across the map and feed", () => {
    const first = `stage:${U1}\nT1`;
    const second = `stage:${U1}\nT2`;
    const due = NOON + 3 * DAY;
    const pass = play(emptyStudy(), first, true, true, NOON);
    it("surfaces due, failed and unsure reviews while preserving stars and access", () => {
        expect(statusOf(nodes, pass, due).get(first)).toMatchObject({ current: true, due: true });
        for (const right of [false, true]) {
            const failed = play(pass, first, right, false, due);
            const later = due + 90 * DAY;
            const status = statusOf(nodes, failed, later);
            expect(status.get(first)).toMatchObject({ current: true, passed: true, stars: 2, needsReview: true });
            expect(status.get(second)?.unlocked).toBe(true);
            expect(nextRound(pack, bank, failed, later)?.topic.topic).toBe("T1");
            const fixed = play(failed, first, true, true, later);
            expect(statusOf(nodes, fixed, later).get(first)).toMatchObject({ needsReview: false, stars: 3 });
            expect(statusOf(nodes, fixed, later).get(second)?.current).toBe(true);
        }
    });
    it("lets learners try the next topic after two misses and still requires the weak topic before the boss", () => {
        const failed = play(play(emptyStudy(), first, false, true, NOON), first, false, true, NOON + 1);
        expect(statusOf(nodes, failed, NOON + 2).get(second)?.current).toBe(true);
        expect(nextRound(pack, bank, failed, NOON + 2)?.topic.topic).toBe("T2");
        const after = play(failed, second, true, true, NOON + 3);
        expect(statusOf(nodes, after, NOON + 4).get(first)).toMatchObject({ weak: true, current: true });
        expect(statusOf(nodes, after, NOON + 4).get(`boss:${U1}`)?.unlocked).toBe(false);
    });
    it("brings a miss back even on a passed exam and excludes used checks across modes", () => {
        const result = finishExam(pass, { at: NOON + 1, id: `boss:${U1}`, answers: [1, 2, 3, 4, 5].map((n) => ({
            id: `T1-${n}`, topic: "T1", unit: U1, right: n !== 1,
        })) });
        expect(statusOf(nodes, result, NOON + 2).get(first)).toMatchObject({ current: true, needsReview: true });
        const review = stageRound(pack.topics[0], bank, result, NOON + 2, random);
        expect(review.mode).toBe("angle");
        expect(review.question?.id).toBe("T1-6");
        expect(statusOf(nodes, play(result, first, true, true, NOON + 2), NOON + 3).get(first)?.needsReview).toBe(false);
    });
    it("distinguishes same-name topics in different units including legacy progress resolved by question id", () => {
        const other = { ...pack.topics[0], unit: U2 };
        const another = { ...bank.questions[0], unit: U2, id: "other" };
        const both = { ...bank, questions: [bank.questions[0], another] };
        const map = buildMap(both, { ...pack, topics: [pack.topics[0], other] });
        const legacy = { ...pass, results: pass.results.map((r) => ({ ...r, unit: undefined })) };
        const missing = { ...legacy, results: legacy.results.map((r) => ({ ...r, questionId: "removed" })) };
        const unresolved = resolveUnits(missing, both);
        expect(unresolved.results).toHaveLength(1);
        expect([...statusOf(map, unresolved, NOON).values()].some((s) => s.passed)).toBe(false);
        expect(resolveUnits(missing, bank).results[0].unit).toBe(U1);
        for (const record of [pass, resolveUnits(legacy, both)]) {
            expect(statusOf(map, record, NOON).get(`stage:${U2}\nT1`)).toMatchObject({ passed: false, current: true });
        }
    });
});
