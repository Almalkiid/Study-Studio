import { describe, expect, it } from "vitest";
import { conceptProgress } from "../src/core/learning";
import { mergeStudy, progressFile, readProgressFile, validateStudy } from "../src/core/progress-file";
import { emptyStudy, type Study } from "../src/core/rounds";
import { latestSnapshots, parseSignals, recordSignals, type SignalInput, type Snapshot } from "../src/core/signals";
import { sameProgress } from "../src/core/sync";

const topic = { unit: "one", topic: "Probability" };
const test: Snapshot = { ...topic, kind: "test", attempted: 4, correct: 3, unsure: 2, observedAt: 60, at: 80, eventId: "1".repeat(32) };
const flash: Snapshot = { ...topic, kind: "flash", attempted: 5, correct: null, unsure: 0, flagged: 1, observedAt: 70, at: 80, eventId: "2".repeat(32) };
const advice: SignalInput[] = [
    { ...topic, kind: "link", prerequisiteUnit: "one", prerequisiteTopic: "Counting", active: true },
    { ...topic, kind: "teach", mode: "ai", rating: "retry" },
    { ...topic, kind: "case", caseId: "statistics-2-1", reason: "guess", right: true },
];
let n = 2;
const id = () => (++n).toString(16).padStart(32, "0");

describe("coaching history", () => {
    it("round-trips only approved fields in the correct subject, outside recall and mastery", () => {
        const study: Study = { ...emptyStudy(), results: [{ ...topic, right: true, sure: true, questionId: "a", at: 1 }] };
        const signals = recordSignals([test, flash], advice, 100, id);
        const annotated = { ...study, signals };
        const file = progressFile(annotated, 200, "statistics");
        expect(readProgressFile(file, "statistics")).toEqual(annotated);
        expect(readProgressFile(file, "physics")).toBeNull();
        expect(conceptProgress(annotated, topic, 200)).toEqual(conceptProgress(study, topic, 200));
        expect(sameProgress(study, annotated)).toBe(false);
        expect(validateStudy({ ...study, signals: [Object.assign({}, test, { transcript: "private" })] })?.signals).toEqual([test]);
        expect(mergeStudy(study, emptyStudy())).not.toHaveProperty("signals");
    });

    it("merges independent simultaneous reflections once and preserves imported totals", () => {
        const a = { ...emptyStudy(), signals: recordSignals([flash], advice, 105, id) };
        const b = { ...emptyStudy(), signals: recordSignals([test], advice.slice(1), 105, id) };
        const combined = mergeStudy(a, b);
        expect(combined.signals).toHaveLength(7);
        expect(mergeStudy(b, a)).toEqual(combined);
        expect(mergeStudy(combined, combined)).toEqual(combined);
        expect(mergeStudy(combined, a)).toEqual(combined);
        expect(latestSnapshots(combined.signals!)).toEqual([test, flash]);
    });

    it("never revives older or less complete studio results, even after merging devices", () => {
        const before = [test, flash];
        const older = { ...test, observedAt: 59, at: 110, eventId: id() };
        const shorter = { ...test, attempted: 3, at: 120, eventId: id() };
        expect(recordSignals(before, [older, test, flash, shorter], 200, id)).toBe(before);
        const other = { ...test, unit: "two", eventId: id() };
        expect(latestSnapshots([test, other, shorter, older])).toEqual([test, other]);
        expect(latestSnapshots([older, shorter, other, test])).toEqual([test, other]);
        const revised = recordSignals(before, [{ ...test, observedAt: 61, correct: 4 }], 200, id);
        expect(latestSnapshots(revised)).toMatchObject([{ correct: 4 }, { correct: null }]);
    });

    it("rejects malformed records before accepting a backup", () => {
        for (const bad of [null, {}, { ...test, correct: 5 }, { ...test, unsure: -1 }, { ...test, attempted: 3.5 },
            { ...test, observedAt: Infinity }, { ...flash, flagged: 7 }, { ...flash, correct: 2 },
            { ...test, eventId: "bad" }, { ...test, kind: "unknown" }, { ...test, kind: "teach", mode: "ai", rating: "passed" },
            { ...test, kind: "link", active: true, prerequisiteUnit: topic.unit, prerequisiteTopic: topic.topic }]) {
            expect(parseSignals([test, bad])).toBeNull();
        }
        expect(validateStudy({ ...emptyStudy(), signals: [{ ...test, correct: -3 }] })).toBeNull();
    });
});
