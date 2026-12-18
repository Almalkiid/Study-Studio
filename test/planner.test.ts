import { describe, expect, it } from "vitest";

import { learningProfile, planFor } from "../src/core/planner";
import { checkBand, emptyStudy, stageRound, type Study } from "../src/core/rounds";
import { type Signal, type SignalInput } from "../src/core/signals";
import { courses } from "../src/subjects";

const day = 86_400_000;
const start = new Date(2026, 4, 1, 12).getTime();
const { bank, pack } = courses.statistics;
const lesson = (index: number) => {
    const { topic, unit } = pack.topics[index];
    return { topic, unit };
};
const result = (index: number, at = start, right = true, sure = true) => {
    const { id: questionId, unit, topic } = bank.questions[index];
    return { questionId, unit, topic, at, right, sure };
};
const signal = (input: SignalInput, at = start): Signal => ({ ...input, at, eventId: at.toString(16).padStart(32, "0") });
const plan = (study: Study) => planFor("statistics", pack, bank, study, start + 100);

describe("personal study plan", () => {
    it("uses course order for new material and lets a learner choose catch-up or new topics", () => {
        expect(plan(emptyStudy()).map((s) => s.topic)).toEqual(pack.topics);
        const study = { ...emptyStudy(), results: [result(10, start, false)] };
        expect(plan(study)[0].topic).toEqual(pack.topics[2]);
        expect(planFor("statistics", pack, bank, study, start, "Catch up").map((s) => s.topic)).toEqual([pack.topics[2]]);
        expect(planFor("statistics", pack, bank, study, start, "New topics").map((s) => s.topic)).not.toContain(pack.topics[2]);
    });

    it("prioritises a due review over ungraded signals and omits unreleased questions", () => {
        const study = {
            ...emptyStudy(), results: [result(10, start - 10 * day)],
            signals: [signal({ ...lesson(0), kind: "teach", rating: "retry", mode: "self" })],
        };
        const steps = plan(study);
        expect(steps[0]).toMatchObject({ topic: lesson(2), approach: "Scheduled check" });
        expect(steps[1].reason).toContain("teach-back");
        expect(planFor("statistics", pack, { ...bank, questions: [] }, study, start)).toEqual([]);
    });

    it("walks multiple foundations in order for repeated misses without duplicating a lesson", () => {
        const study = { ...emptyStudy(), results: [result(20, start, false), result(21, start + 1, false)] };
        const steps = plan(study);
        expect(steps.slice(0, 3).map((s) => s.topic)).toEqual(pack.topics.slice(2, 5));
        expect(steps[0].reason).toContain("foundation");
        expect(steps[2].approach).toBe("Two worked examples");
        expect(new Set(steps.map((s) => s.topic)).size).toBe(steps.length);
        expect(steps).toHaveLength(6);
    });

    it("honours a learner's own prerequisite in a private course", () => {
        const study = { ...emptyStudy(), signals: [signal({ kind: "link", ...lesson(0),
            prerequisiteUnit: lesson(3).unit, prerequisiteTopic: lesson(3).topic, active: true })] };
        expect(planFor("personal", pack, bank, study, start)[0].topic).toEqual(pack.topics[3]);
    });

    it("applies the latest reflection, preserves scores, and stops prompting after a confident success", () => {
        const reflection = { ...lesson(2), kind: "case", caseId: "case", right: false, reason: "method" } as const;
        const study = { ...emptyStudy(), signals: [signal(reflection)] };
        expect(plan(study)[0].reason).toContain("step");
        expect(study.results).toEqual([]);
        expect(plan({ ...study, results: [result(10, start + 1)] }).some((step) => step.topic === pack.topics[2])).toBe(false);
        study.signals.unshift(signal({ ...reflection, right: true, reason: "clear" }, start + 1));
        expect(plan(study)).toEqual(plan(emptyStudy()));
    });

    it("only surfaces a recurring learner reflection after separate days", () => {
        const reflection = { ...lesson(2), kind: "case", caseId: "case", right: false, reason: "reading" } as const;
        const study = { ...emptyStudy(), signals: [signal(reflection), signal(reflection, start + 1)] };
        expect(learningProfile(study, start + day).reflection).toBeUndefined();
        study.signals.push(signal(reflection, start + day));
        expect(learningProfile(study, start + day).reflection).toMatchObject({ days: 2, label: "I overlooked a detail" });
    });

    it("looks at the source date for companion evidence, ignoring superseded snapshots", () => {
        const snapshot = { ...lesson(2), kind: "test", attempted: 2, correct: 1, unsure: 1, observedAt: start } as const;
        const study = { ...emptyStudy(), signals: [signal(snapshot, start + 50)] };
        expect(plan(study)[0].reason).toContain("Test Prep");
        expect(plan({ ...study, results: [result(10, start + 10)] })[0].topic).toEqual(pack.topics[0]);
        study.signals.push(signal({ ...snapshot, correct: 2, unsure: 0, observedAt: start + 30 }));
        expect(plan(study)).toEqual(plan(emptyStudy()));
        study.signals.push(signal({ ...snapshot, kind: "flash", correct: null, flagged: 1, unsure: 0 }));
        expect(plan(study)[0].reason).toContain("Flashcard Studio");
        expect(learningProfile(study, start).snapshots).toBe(2);
    });
});

describe("adaptive questions", () => {
    for (const course of Object.values(courses)) {
        it("covers every original " + course.pack.subject + " lesson with core, application and stretch items", () => {
            for (const t of course.pack.topics) {
                const qs = course.bank.questions.filter((q) => q.topic === t.topic && q.unit === t.unit);
                expect(new Set(qs.map(checkBand))).toEqual(new Set([0, 1, 2]));
                const pick = (s: Study, at = start) => stageRound(t, course.bank, s, at, () => 0).question!;
                const first = pick(emptyStudy());
                expect(checkBand(first)).toBe(1);
                const history = { topic: t.topic, unit: t.unit, at: start, questionId: first.id, right: false, sure: true };
                expect(checkBand(pick({ ...emptyStudy(), results: [history] }))).toBe(0);
                history.right = true;
                expect(checkBand(pick({ ...emptyStudy(), results: [history] }, start + day))).toBe(2);
                expect(pick({ ...emptyStudy(), results: [history] }, start + 15 * day)).toBe(first);
                expect(checkBand({ ...first })).toBeUndefined();
            }
        });
    }

    it("favours new items over reusing a preferred difficulty and adapts support on unlabelled courses", () => {
        const study = { ...emptyStudy(), results: [1, 2, 0].map((i) => result(i, start + i, true, false)) };
        const round = stageRound(pack.topics[0], bank, study, start + 10);
        expect([3, 4].map((i) => bank.questions[i].id)).toContain(round.question?.id);
        const imported = stageRound(pack.topics[0], structuredClone(bank), study, start + 10);
        expect(imported.cards.filter((c) => c.kind === "explain")).toHaveLength(2);
    });
});

it("reports first checks and exact-question 24h returns separately and excludes same-day repeats", () => {
    const study = { ...emptyStudy(), results: [result(1, start + day), result(0, start, false),
        result(1, start, true, false), result(0, start + 1), result(0, start + day)] };
    const p = learningProfile(study, start + day);
    expect(p).toMatchObject({
        checks: 5, days: 2, first: { total: 2, correct: 1 }, delayed: { total: 1, correct: 1 },
        confident: 4, confidentMisses: 1, unsureCorrect: 1,
    });
    expect(p.weeks[3]).toEqual({ checks: 5, correct: 4 });
    expect(learningProfile(study, start + 31 * day).weeks.every((w) => w.checks === 0)).toBe(true);
});
