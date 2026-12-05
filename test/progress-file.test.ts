import { describe, expect, it } from "vitest";

import { mergeStudy, progressFile, readProgressFile } from "../src/core/progress-file";
import { emptyStudy, type Study } from "../src/core/rounds";

const NOON = new Date(2026, 11, 5, 12).getTime();
const result = (topic: string, questionId: string, at: number) => ({ topic, questionId, right: true, sure: true, at });
const exam = (id: string, at: number) => ({ id, at, answers: [{ id: "q1", topic: "Apples", right: true }] });
const a: Study = { results: [result("Apples", "A0", 1000), result("Pears", "P0", 3000)], shown: ["c1", "c2"], exams: [exam("boss", 2000)] };
const b: Study = { results: [result("Pears", "P0", 3000), result("Apples", "A1", 2000)], shown: ["c2", "c3"], exams: [exam("boss", 2000), exam("tower", 500)] };

describe("progress file", () => {
    it("round-trips a study through a progress file", () => {
        expect(readProgressFile(progressFile(a, NOON))).toEqual(a);
    });

    it("rejects files that are not Study Studio progress", () => {
        const testPrep = JSON.stringify({ app: "test-prep-studio", version: 1, bank: {}, progress: {} });
        const wrongVersion = JSON.stringify({ format: "study-studio-progress", schemaVersion: 2, exportedAt: "", study: a });
        for (const text of [testPrep, "{}", "\"x\"", "not json", wrongVersion]) expect(readProgressFile(text)).toBeNull();
    });

    it("rejects files with malformed entries", () => {
        const file = (study: unknown) => JSON.stringify({ format: "study-studio-progress", schemaVersion: 1, study });
        const { at: _at, ...noAt } = result("Apples", "A0", 1);
        expect(readProgressFile(file({ results: [null], shown: [] }))).toBeNull();
        expect(readProgressFile(file({ results: [noAt], shown: [] }))).toBeNull();
        expect(readProgressFile(file({ results: [], shown: [3] }))).toBeNull();
        expect(readProgressFile(file({ results: [], shown: [], exams: [{ id: "x", at: 1 }] }))).toBeNull();
    });

    it("reads a missing exams list as empty", () => {
        const text = JSON.stringify({ format: "study-studio-progress", schemaVersion: 1, study: { results: [], shown: [] } });
        expect(readProgressFile(text)).toEqual(emptyStudy());
    });

    it("merging adds what is new and never duplicates", () => {
        const m = mergeStudy(a, b);
        expect(m.results.map((r) => r.questionId)).toEqual(["A0", "A1", "P0"]);
        expect(m.shown).toEqual(["c1", "c2", "c3"]);
        expect(m.exams!.map((e) => e.id)).toEqual(["tower", "boss"]);
        expect(mergeStudy(m, b)).toEqual(m);
        const old: Study = { results: a.results, shown: a.shown };
        expect(mergeStudy(emptyStudy(), old)).toEqual({ ...old, exams: [] });
    });
});
