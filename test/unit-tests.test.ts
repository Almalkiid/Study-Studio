import { describe, expect, it } from "vitest";

import { fixRounds, quickRound, studyDays } from "../src/core/habits";
import { conceptProgress } from "../src/core/learning";
import { buildMap, examPasses, examRule, pickExam, skipTest, statusOf, unitTest } from "../src/core/map";
import { planFor } from "../src/core/planner";
import { mergeStudy, validateStudy } from "../src/core/progress-file";
import { emptyStudy, type ExamResult, type Study } from "../src/core/rounds";
import { courses } from "../src/subjects";

const { bank, pack } = courses.statistics;
const nodes = buildMap(bank, pack, false);
const [one, two] = nodes.filter((n) => n.kind === "boss");
const day = (n: number, hour = 12) => new Date(2026, 11, n, hour).getTime();
const sit = (id: string, at: number, right: number, unit = one.unit!): ExamResult => ({ id, at,
    answers: bank.questions.filter((q) => q.unit === unit).slice(0, 5).map((q, i) => ({ id: q.id, topic: q.topic, unit, right: i < right })) });
const study = (...exams: ExamResult[]): Study => ({ ...emptyStudy(), exams });
const skip = "skip:" + one.unit, gold = "gold:" + one.unit;
const stages = (unit: string | null) => nodes.filter((n) => n.kind === "stage" && n.unit === unit);

describe("the skip test", () => {
    it("is five questions from the unit, with four right to pass", () => {
        const test = skipTest(nodes, statusOf(nodes, emptyStudy(), day(5)), emptyStudy(), one.unit!, day(5))!;
        expect([test.id, examRule(test, bank)]).toEqual([skip, { size: 5, pass: 0.8 }]);
        const picked = pickExam(bank, test, emptyStudy());
        expect(picked).toHaveLength(5);
        expect(picked.every((q) => q.unit === one.unit)).toBe(true);
        expect([sit(skip, 0, 4), sit(skip, 0, 3)].map(examPasses)).toEqual([true, false]);
    });
    it("opens the next unit when passed, without stars or invented progress", () => {
        const s = study(sit(skip, day(5), 4));
        const status = statusOf(nodes, s, day(5));
        for (const n of stages(one.unit)) expect(status.get(n.id)).toMatchObject({ passed: true, skipped: true, stars: 0, unlocked: true, current: false });
        expect(status.get(one.id)!.passed).toBe(true);
        expect(status.get(stages(two.unit)[0].id)!.current).toBe(true);
        expect(conceptProgress(s, pack.topics[0], day(5)).state).toBe("new");
    });
    it("changes nothing when failed: no unlocked lessons, no mistakes to fix", () => {
        const s = study(sit("skip:" + two.unit, day(4), 1, two.unit!));
        const before = statusOf(nodes, emptyStudy(), day(5)), after = statusOf(nodes, s, day(5));
        for (const n of nodes) expect(after.get(n.id)).toEqual(before.get(n.id));
        expect(fixRounds(pack, bank, s, day(5)).size).toBe(0);
        expect(planFor("statistics", pack, bank, s, day(5))).toEqual(planFor("statistics", pack, bank, emptyStudy(), day(5)));
    });
    it("is offered once a day, and only before any work in the unit", () => {
        const offer = (s: Study, now: number) => skipTest(nodes, statusOf(nodes, s, now), s, one.unit!, now)?.id ?? null;
        expect(offer(study(sit(skip, day(5), 2)), day(5, 20))).toBeNull();
        expect(offer(study(sit(skip, day(5), 2)), day(6))).toBe(skip);
        expect(offer(study(sit(skip, day(5), 5)), day(6))).toBeNull();
        const q = bank.questions[0];
        expect(offer({ ...emptyStudy(), results: [{ topic: q.topic, unit: q.unit, questionId: q.id, at: day(4), right: true, sure: true }] }, day(6))).toBeNull();
    });
    it("keeps skipped lessons out of the plan and the easy start, until one is taken", () => {
        const s = study(sit(skip, day(5), 5));
        expect(planFor("statistics", pack, bank, s, day(5)).some((p) => p.topic.unit === one.unit)).toBe(false);
        expect(quickRound(nodes, statusOf(nodes, s, day(6)), bank, s, day(6))!.topic.unit).toBe(two.unit);
        const q = bank.questions[0];
        s.results.push({ topic: q.topic, unit: q.unit, questionId: q.id, at: day(6), right: true, sure: true });
        expect(statusOf(nodes, s, day(6)).get(stages(one.unit)[0].id)).toMatchObject({ skipped: false, stars: 2 });
    });
});

describe("the gold test", () => {
    const state = (s: Study, now: number) => statusOf(nodes, s, now).get(one.id)!.gold;
    it("opens the day after the unit is passed, by boss or skip test", () => {
        expect(state(emptyStudy(), day(5))).toBeNull();
        for (const id of [one.id, skip]) {
            expect(state(study(sit(id, day(5), 4)), day(5, 23))).toBe("later");
            expect(state(study(sit(id, day(5), 4)), day(6, 1))).toBe("ready");
        }
        expect(state(study(sit(one.id, day(5), 3)), day(8))).toBeNull();
    });
    it("can be tried once a day until it is won, and then stays gold", () => {
        const s = study(sit(one.id, day(5), 5), sit(gold, day(6), 3));
        expect([state(s, day(6, 20)), state(s, day(7))]).toEqual(["later", "ready"]);
        s.exams!.push(sit(gold, day(7), 4));
        expect([state(s, day(7)), state(s, day(20))]).toEqual(["won", "won"]);
    });
    it("counts a miss as a mistake to fix, because the unit was taught", () => {
        expect(fixRounds(pack, bank, study(sit(one.id, day(5), 5), sit(gold, day(6), 4)), day(7)).get(one.unit!)).toHaveLength(1);
        expect(unitTest("gold", one)).toMatchObject({ id: gold, kind: "boss", unit: one.unit });
    });
});

it("keeps both tests through backups and merges, and counts them as study", () => {
    const s = study(sit(skip, day(5), 5), sit(gold, day(6), 5));
    expect(validateStudy(JSON.parse(JSON.stringify(s)))).toEqual({ ...s, shown: [] });
    expect(mergeStudy(study(s.exams![1]), study(s.exams![0])).exams).toEqual(s.exams);
    expect(studyDays(s, day(6)).days).toBe(2);
});
