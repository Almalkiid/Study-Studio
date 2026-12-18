import { createEmptyCard, fsrs, Rating } from "ts-fsrs";
import { describe, expect, it } from "vitest";

import { conceptProgress } from "../src/core/learning";
import { buildMap, statusOf } from "../src/core/map";
import { mergeStudy, progressFile, readProgressFile } from "../src/core/progress-file";
import { type CheckResult, emptyStudy, nextRound, type Study, stageRound } from "../src/core/rounds";
import { courses } from "../src/subjects";

const { bank, pack } = courses.statistics;
const [first, second] = pack.topics;
const ids = (which: typeof first) => bank.questions.filter((q) => q.topic === which.topic && q.unit === which.unit).map((q) => q.id);
const [a, b, c] = ids(first);
const [d] = ids(second);
const day = 86_400_000;
const now = Date.UTC(2026, 11, 18, 12);
const answer = (questionId: string, at: number, right = true, sure = true): CheckResult => {
    const { unit, topic } = bank.questions.find((q) => q.id === questionId)!;
    return { unit, topic, questionId, at, right, sure };
};
const study = (...results: CheckResult[]): Study => ({ ...emptyStudy(), results });
const progress = (record: Study, at: number) => conceptProgress(record, first, at, ids(first));
const check = (record: Study, at: number) => stageRound(first, bank, record, at, () => .99);
const current = (record: Study, at: number) => {
    const map = buildMap(bank, pack, false);
    const status = statusOf(map, record, at);
    return map.filter((n) => status.get(n.id)?.current).map((n) => n.topicName);
};

describe("per-question FSRS projection", () => {
    const scheduler = fsrs({ request_retention: 0.9, enable_short_term: false, enable_fuzz: false });
    it("replays the actual Again, Hard and Good schedules, including the next interval and recall", () => {
        for (const grade of [Rating.Again, Rating.Hard, Rating.Good] as const) {
            const initial = scheduler.next(createEmptyCard(new Date(now)), new Date(now), grade).card;
            const attempt = answer(a, now, grade !== Rating.Again, grade === Rating.Good);
            const dueAt = initial.due.getTime();
            expect(progress(study(attempt), dueAt)).toMatchObject({
                dueAt, reviewId: a, recall: scheduler.get_retrievability(initial, initial.due, false),
            });
            const repeated = scheduler.next(initial, initial.due, Rating.Good).card;
            expect(progress(study(attempt, answer(a, dueAt)), dueAt).dueAt).toBe(repeated.due.getTime());
        }
    });

    it("reviews the scheduled item and queues a different question for delayed evidence", () => {
        const firstPass = study(answer(a, now));
        const due = progress(firstPass, now).dueAt!;
        expect(progress(firstPass, now)).toMatchObject({ mastery: "Learning", independentAt: now + day });
        expect(check(firstPass, now + day).question?.id).not.toBe(a);
        expect(check(firstPass, due).question?.id).toBe(a);
        const repeat = study(answer(a, now), answer(a, due));
        expect(progress(repeat, due)).toMatchObject({ distinct: 1, delayed: false, mastery: "Learning", reviewId: null });
        expect(progress(repeat, due).dueAt! - due).toBeGreaterThan(due - now);
        expect(check(repeat, due).question?.id).not.toBe(a);
        expect(progress(study(...repeat.results, answer(b, due + 1)), due + 1).mastery).toBe("Demonstrated");
    });

    it("keeps simultaneous memory items separate and skips retired IDs", () => {
        const record = study(answer(a, now), answer(b, now + day));
        const due = progress(record, now + day).dueAt!;
        const next = study(...record.results, answer(a, due));
        expect(progress(next, due).dueAt).toBe(due + day);
        expect(check(next, due + day).question?.id).toBe(b);
        expect(conceptProgress(record, first, due, [b])).toMatchObject({ reviewId: null, dueAt: due + day });
    });

    it("does not schedule a nonexistent second variant or call repeated passes mastery", () => {
        const record = study(answer(a, now), answer(a, now + day));
        const single = { ...bank, questions: bank.questions.filter((q) => q.id === a) };
        const map = buildMap(single, pack, false);
        expect(statusOf(map, record, now + day).get(map[0].id)?.progress).toMatchObject({
            state: "known", independentAt: null, mastery: "Learning", distinct: 1,
        });
    });

    it("derives the same schedule after out-of-order imports or merging the same backup again", () => {
        const one = study(answer(a, now), answer(b, now + day));
        const two = study(answer(a, now + 3 * day, false));
        const restored = readProgressFile(progressFile(one, now))!;
        const canonical = progress(study(...one.results, ...two.results), now + 5 * day);
        const merged = mergeStudy(two, restored);
        expect(progress(mergeStudy(merged, restored), now + 5 * day)).toEqual(canonical);
        expect(progress(study(...two.results, ...one.results), now + 5 * day)).toEqual(canonical);
    });
});

describe("adaptive checks and evidence", () => {
    it("keeps recognition in one sitting separate from delayed evidence and from stars", () => {
        expect(progress(emptyStudy(), now)).toMatchObject({ mastery: "New", dueAt: null, recall: null });
        const recent = study(answer(a, now), answer(b, now + day - 1));
        expect(progress(recent, now + day)).toMatchObject({ mastery: "Learning", delayed: false, distinct: 2 });
        const different = study(answer(a, now), answer(b, now + day));
        expect(progress(different, now + day)).toMatchObject({ mastery: "Demonstrated", delayed: true, distinct: 2 });
        const challenged = study(...different.results, answer(c, now + day + 1, true, false));
        expect(progress(challenged, now + day + 1)).toMatchObject({
            mastery: "Needs review", distinct: 0, attempts: 3, correct: 3, unsure: 1, delayed: false,
        });
        const map = buildMap(bank, pack, false);
        expect(statusOf(map, challenged, now + day + 1).get(map[0].id)).toMatchObject({ passed: true, stars: 2 });
    });

    it("can use a delayed repeat when there was a different confident check at least a day earlier", () => {
        const warmup = study(answer(a, now), answer(b, now + 100));
        expect(progress(study(...warmup.results, answer(a, now + day)), now + day).delayed).toBe(false);
        expect(progress(study(...warmup.results, answer(a, now + day + 100)), now + day + 100).delayed).toBe(true);
    });

    it("keeps an unsure first answer on the review list and treats simultaneous conflicting evidence conservatively", () => {
        const uncertain = study(answer(a, now, true, false));
        const map = buildMap(bank, pack, false);
        expect(statusOf(map, uncertain, now).get(map[0].id)).toMatchObject({ needsReview: true, passed: false });
        const attempts = [answer(a, now), answer(b, now + day), answer(c, now + day, false)];
        for (const order of [attempts, [...attempts].reverse()]) {
            expect(progress(study(...order), now + day)).toMatchObject({ mastery: "Needs review", distinct: 0 });
        }
    });

    it("a missed challenge overrides prior evidence, while a correct challenge cannot grant mastery", () => {
        const record = study(answer(a, now), answer(b, now + day));
        const exam = (right: boolean, at: number) => ({ id: "boss:1", at, answers: [{ id: c, unit: first.unit, topic: first.topic, right }] });
        const failed = { ...record, exams: [exam(false, now + day + 2), exam(true, now + day + 3)] };
        expect(progress(failed, now + day + 3)).toMatchObject({ mastery: "Needs review", attempts: 2, misses: 1, distinct: 0 });
        expect(progress({ ...emptyStudy(), exams: [exam(true, now)] }, now).mastery).toBe("New");
    });

    it("prioritizes a confident mistake over an unsure success in both the feed and the map", () => {
        const record = study(answer(a, now), answer(d, now), answer(a, now + 1, true, false), answer(d, now + 2, false));
        expect(current(record, now + 3)).toEqual([second.topic]);
        const round = nextRound(pack, bank, record, now + 3)!;
        expect(round.topic).toEqual(second);
        expect(round.question?.id).not.toBe(d);
    });

    it("orders overdue reviews by estimated recall and ignores unrelated units", () => {
        const record = study(answer(a, now), answer(d, now - 14 * day), { ...answer(a, now, false), unit: "Elsewhere" });
        expect(current(record, now + 4 * day)).toEqual([second.topic]);
        expect(nextRound(pack, bank, record, now + 4 * day)?.question?.id).toBe(d);
        expect(progress(record, now).attempts).toBe(1);
    });

    it("alternates examples and checks after a pair of misses", () => {
        const record = study(answer(a, now, false), answer(b, now + 1, false));
        const round = check(record, now + 2);
        expect(round.cards.map((card) => card.kind === "explain")).toEqual([true, false, true, false]);
        expect(new Set(round.cards.map((card) => card.id)).size).toBe(4);
        expect(current(record, now + 2)).toEqual([second.topic]);
    });
});
