import { describe, expect, it } from "vitest";

import { buildMap, examRule, finishExam, pickExam, statusOf } from "../src/core/map";
import { readPackFile } from "../src/core/pack";
import { emptyStudy, finishRound, stageRound } from "../src/core/rounds";
import { courses } from "../src/subjects";
import { statistics } from "../src/subjects/statistics";
import { physics } from "../src/subjects/physics";

for (const course of [statistics, physics]) describe(course.title, () => {
    const { bank, pack } = courses[course.id];
    const nodes = buildMap(bank, pack, false);
    it("has a complete, validated starter course with six topics and independent checks", () => {
        expect(readPackFile(JSON.stringify(pack))).toEqual({ pack });
        expect(pack.topics).toHaveLength(6);
        expect(bank.questions).toHaveLength(30);
        const all = [...bank.questions.map((q) => q.text), ...pack.topics.flatMap((t) => t.cards.map((c) => c.prompt))];
        expect(new Set(all).size).toBe(78);
        expect(new Set(bank.questions.map((q) => q.id)).size).toBe(30);
        const topics = course.units.flatMap((u) => u.topics);
        pack.topics.forEach((t, i) => {
            const qs = bank.questions.filter((q) => q.unit === t.unit && q.topic === t.topic);
            const cards = t.cards.filter((c) => c.kind !== "explain");
            expect(cards).toHaveLength(4);
            expect(qs).toHaveLength(5);
            cards.forEach((c, j) => {
                expect(new Set(c.choices).size).toBe(3);
                expect(c.choices[c.answer]).toBe(topics[i].practice[j][1]);
            });
            qs.forEach((q, j) => {
                expect(new Set(q.options).size).toBe(3);
                expect(q.options[q.answer]).toBe(topics[i].checks[j][1]);
            });
        });
    });
    it("can be finished from an empty record through both bosses and its final tower", () => {
        let study = emptyStudy();
        expect(nodes.map((n) => n.kind)).toEqual(["stage", "stage", "stage", "boss", "stage", "stage", "stage", "boss", "tower"]);
        for (const [at, n] of nodes.entries()) {
            expect(statusOf(nodes, study, at).get(n.id)?.current).toBe(true);
            if (n.kind === "stage") {
                const round = stageRound(n.topic!, bank, study, at);
                expect(round.cards).toHaveLength(4);
                study = finishRound(study, round, { topic: n.topicName!, questionId: round.question!.id, right: true, sure: true, at });
            } else {
                const items = pickExam(bank, n, study);
                expect(items).toHaveLength(examRule(n, bank).size);
                study = finishExam(study, { id: n.id, at, answers: items.map(({ id, unit, topic }) => ({ id, unit, topic, right: true })) });
            }
        }
        expect([...statusOf(nodes, study, 10).values()].every((s) => s.passed && !s.current)).toBe(true);
    });
});
