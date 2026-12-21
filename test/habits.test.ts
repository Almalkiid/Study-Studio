import { describe, expect, it } from "vitest";

import { answeredToday, caseStop, fixRounds, quickRound, stillOpen, studyDays } from "../src/core/habits";
import { buildMap, statusOf } from "../src/core/map";
import { mergeStudy, validateStudy } from "../src/core/progress-file";
import { emptyStudy, finishRound, type Study } from "../src/core/rounds";
import { courses } from "../src/subjects";

const { bank, pack } = courses.statistics;
const day = (n: number, hour = 12) => new Date(2026, 11, n, hour).getTime();
const first = bank.questions[0];
const answer = (at: number, q = first, right = true, sure = true) => ({ topic: q.topic, unit: q.unit, questionId: q.id, at, right, sure });
const studied = (...days: number[]): Study => ({ ...emptyStudy(), results: days.map((d) => answer(day(d))) });

describe("study days", () => {
    it("counts nothing before the first answer and does not hold today against you", () => {
        expect(studyDays(emptyStudy(), day(5))).toEqual({ days: 0, rests: 2, earnBack: null });
        expect(studyDays(studied(3, 4), day(5)).days).toBe(2);
        expect(studyDays(studied(3, 4, 5), day(5)).days).toBe(3);
    });
    it("uses rest days for up to two missed days, together or apart", () => {
        expect(studyDays(studied(1, 2, 3, 5), day(5))).toEqual({ days: 4, rests: 1, earnBack: null });
        expect(studyDays(studied(1, 2, 3, 6), day(6))).toEqual({ days: 4, rests: 0, earnBack: null });
        expect(studyDays(studied(1, 3, 5), day(5))).toEqual({ days: 3, rests: 0, earnBack: null });
    });
    it("earns a rest day back after five study days, never above two", () => {
        expect(studyDays(studied(1, 3, 4, 5, 6), day(6)).rests).toBe(1);
        expect(studyDays(studied(1, 3, 4, 5, 6, 7), day(7)).rests).toBe(2);
        expect(studyDays(studied(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11), day(11)).rests).toBe(2);
    });
    it("ends the count on the third missed day and offers it back for three days", () => {
        expect(studyDays(studied(1, 2, 3), day(6))).toMatchObject({ days: 3, rests: 0, earnBack: null });
        expect(studyDays(studied(1, 2, 3), day(7))).toEqual({ days: 0, rests: 2, earnBack: { days: 3, left: 3 } });
        expect(studyDays(studied(1, 2, 3), day(9)).earnBack).toEqual({ days: 3, left: 3 });
        expect(studyDays(studied(1, 2, 3), day(10)).earnBack).toBeNull();
        expect(studyDays(studied(1, 2), day(7)).earnBack).toBeNull();
    });
    it("gives the count back after three answers in one day, even on the second day back", () => {
        expect(studyDays(studied(1, 2, 3, 7), day(7))).toEqual({ days: 1, rests: 2, earnBack: { days: 3, left: 2 } });
        expect(studyDays(studied(1, 2, 3, 7, 7, 7), day(7))).toEqual({ days: 4, rests: 2, earnBack: null });
        expect(studyDays(studied(1, 2, 3, 7, 8, 8, 8), day(8)).days).toBe(5);
        expect(studyDays(studied(1, 2, 3, 10, 10, 10), day(10)).days).toBe(1);
    });
    it("counts a unit review as study, and ignores answers dated in the future", () => {
        const study = { ...studied(1, 9), exams: [{ id: "boss:x", at: day(2), answers: [{ id: first.id, topic: first.topic, right: true }] }] };
        expect(studyDays(study, day(2)).days).toBe(2);
    });
    it("agrees on both devices after a merge", () => {
        const a = studied(1, 2, 5), b = studied(3, 6);
        expect(studyDays(mergeStudy(a, b), day(6))).toEqual(studyDays(mergeStudy(b, a), day(6)));
    });
    it("stays quick with a wildly wrong device clock", () => {
        const study = { ...emptyStudy(), results: [answer(-8.6e15), answer(day(5))] };
        expect(studyDays(study, day(5)).days).toBe(1);
    });
});

describe("fixing past mistakes", () => {
    const unit = first.unit;
    const own = bank.questions.filter((q) => q.unit === unit);
    const missed = (at: number, ...qs: typeof own): Study => ({ ...emptyStudy(), results: qs.map((q, i) => answer(at + i, q, false)) });

    const fixes = (p: typeof pack, b: typeof bank, study: Study, now: number, of = unit) => fixRounds(p, b, study, now).get(of) ?? [];

    it("waits until another day, keeps to the unit and stops at five, oldest first", () => {
        expect(fixes(pack, bank, missed(day(5), first), day(5, 20))).toEqual([]);
        const rounds = fixes(pack, bank, missed(day(4), ...own.slice(0, 7)), day(5));
        expect(rounds.map((r) => r.question!.id)).toEqual(own.slice(0, 5).map((q) => q.id));
        expect(fixes(pack, bank, missed(day(4), first), day(5), "Another unit")).toEqual([]);
    });
    it("collects unit review misses, but a right answer there closes nothing", () => {
        const exam = (at: number, right: boolean) => ({ id: "boss:" + unit, at, answers: [{ id: first.id, topic: first.topic, unit, right }] });
        const study = { ...emptyStudy(), exams: [exam(day(3), false), exam(day(4), true)] };
        expect(fixes(pack, bank, study, day(5))).toHaveLength(1);
    });
    it("closes a mistake after right and sure on two days, and records it like any check", () => {
        let study = missed(day(3), first);
        for (const d of [4, 5]) {
            const [round] = fixes(pack, bank, study, day(d));
            study = finishRound(study, round, answer(day(d)));
            expect(fixes(pack, bank, study, day(d, 20))).toEqual([]);
        }
        expect(fixes(pack, bank, study, day(6))).toEqual([]);
        expect(validateStudy(study)).not.toBeNull();
    });
    it("counts what is still open once today's answers are in", () => {
        const study = missed(day(3), first, own[1]);
        const ids = [first.id, own[1].id];
        study.results.push(answer(day(4)), answer(day(5)), answer(day(5), own[1]));
        expect(stillOpen(study, ids)).toBe(1);
        expect(stillOpen(study, [first.id])).toBe(0);
    });
    it("keeps each unit's mistakes apart", () => {
        const other = bank.questions.find((q) => q.unit !== unit)!;
        const study = missed(day(3), first, other);
        expect(fixes(pack, bank, study, day(5))).toHaveLength(1);
        expect(fixes(pack, bank, study, day(5), other.unit).map((r) => r.question!.id)).toEqual([other.id]);
    });
    it("skips questions that are no longer in the bank or have no cards", () => {
        const study = missed(day(3), first);
        expect(fixes(pack, { ...bank, questions: [] }, study, day(5))).toEqual([]);
        expect(fixes({ ...pack, topics: [] }, bank, study, day(5))).toEqual([]);
    });
});

describe("the one-minute start and the case stop", () => {
    it("treats a unit review as today's first answer", () => {
        const exam = { id: "boss:u", at: day(5), answers: [{ id: first.id, topic: first.topic, unit: first.unit, right: true }] };
        expect(answeredToday(studied(4), day(5))).toBe(false);
        expect(answeredToday(studied(5), day(5, 20))).toBe(true);
        expect(answeredToday({ ...emptyStudy(), exams: [exam] }, day(5, 20))).toBe(true);
    });
    const nodes = buildMap(bank, pack, false);
    const [one, two] = nodes.filter((n) => n.kind === "stage");
    const question = (topic: string | null) => bank.questions.find((q) => q.topic === topic)!;
    const quick = (study: Study, now: number) => quickRound(nodes, statusOf(nodes, study, now), bank, study, now, () => 0)!;

    it("opens the first topic with two cards for a new learner", () => {
        const round = quick(emptyStudy(), day(5));
        expect([round.topic.topic, round.mode, round.cards.length]).toEqual([one.topicName, "new", 2]);
    });
    it("goes straight to a question on the passed topic seen longest ago, or one that is due", () => {
        const study = { ...emptyStudy(), results: [answer(day(4), question(two.topicName)), answer(day(4, 14), question(one.topicName))] };
        const soon = quick(study, day(4, 20));
        expect([soon.topic.topic, soon.cards]).toEqual([two.topicName, []]);
        expect(quick(study, day(20)).topic.topic).toBe(one.topicName);
    });
    it("offers a case once a topic is passed, a new one before a finished one", () => {
        const stop = (study: Study) => caseStop("statistics", nodes, statusOf(nodes, study, day(5)), study, one.unit!);
        expect(stop(emptyStudy())).toBeNull();
        const study: Study = { ...emptyStudy(), results: [answer(day(4), question(one.topicName)), answer(day(4), question(two.topicName))] };
        const start = stop(study)!;
        expect([start.topic.topic, start.done]).toEqual([one.topicName, false]);
        study.signals = [{ kind: "case", eventId: "a".repeat(32), at: day(4), unit: one.unit!, topic: one.topicName!, caseId: start.item.id, right: true, reason: "clear" }];
        expect(stop(study)!.topic.topic).toBe(two.topicName);
        study.results.pop();
        expect(stop(study)).toMatchObject({ done: true, topic: { topic: one.topicName } });
    });
});
