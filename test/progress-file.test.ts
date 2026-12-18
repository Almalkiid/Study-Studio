import { describe, expect, it } from "vitest";

import type { TopicPack } from "../src/core/pack";
import { mergeStudy, progressFile, readProgressFile } from "../src/core/progress-file";
import { emptyStudy, finishRound, stageRound, type Study } from "../src/core/rounds";

const NOON = new Date(2026, 11, 5, 12).getTime();
const result = (topic: string, questionId: string, at: number) => ({ topic, questionId, right: true, sure: true, at });
const exam = (id: string, at: number) => ({ id, at, answers: [{ id: "q1", topic: "Apples", right: true }] });
const a: Study = { results: [result("Apples", "A0", 1000), result("Pears", "P0", 3000)], shown: ["c1", "c2"], exams: [exam("boss", 2000)] };
const b: Study = { results: [result("Pears", "P0", 3000), result("Apples", "A1", 2000)], shown: ["c2", "c3"], exams: [exam("boss", 2000), exam("tower", 500)] };

describe("progress file", () => {
    it("round-trips a study through a progress file", () => {
        expect(readProgressFile(progressFile(a, NOON))).toEqual(a);
    });

    it("isolates subjects and only restores unlabelled v1 backups into personal study", () => {
        const legacy = JSON.stringify({ format: "study-studio-progress", schemaVersion: 1, study: a });
        const demo = progressFile(a, NOON, "demo");
        expect(readProgressFile(demo, "demo")).toEqual(a);
        expect(readProgressFile(demo)).toBeNull();
        expect(readProgressFile(demo, "other")).toBeNull();
        expect(readProgressFile(progressFile(a, NOON), "demo")).toBeNull();
        expect(readProgressFile(legacy)).toEqual(a);
        expect(readProgressFile(legacy, "demo")).toBeNull();
        expect(readProgressFile(JSON.stringify({ ...JSON.parse(legacy), subject: null }))).toBeNull();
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
        for (const bad of [{ shown: [3] }, { shown: ["other"] }, { shown: ["extra", "c1"] }, { unit: null }, { at: 1e50 }]) {
            expect(readProgressFile(file({ results: [{ ...a.results[0], ...bad }], shown: ["c1"] }))).toBeNull();
        }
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

    it("restores repeated card appearances and the same next review on a clean device", () => {
        const topic: TopicPack = {
            topic: "Apples", unit: "Fruit",
            cards: ["a", "b", "c", "d", "e"].map((id, i) => ({
                id, kind: i < 2 ? "explain" : "pick", prompt: "?", choices: ["A", "B"], answer: 0, why: ".",
            })),
        };
        let study = emptyStudy();
        for (let i = 0; i < 4; i++) {
            const at = NOON + i * 3 * 86_400_000;
            const round = stageRound(topic, null, study, at);
            study = finishRound(study, round, result(topic.topic, "A" + i, at));
        }
        expect(study.shown).toHaveLength(10);
        expect(study.results.flatMap((r) => r.shown)).toEqual(study.shown);
        const restored = mergeStudy(emptyStudy(), readProgressFile(progressFile(study, NOON))!);
        expect(restored).toEqual(study);
        const later = NOON + 12 * 86_400_000;
        expect(stageRound(topic, null, restored, later).cards).toEqual(stageRound(topic, null, study, later).cards);
    });

    it("keeps repeated legacy appearances when restoring a full or partially overlapping history", () => {
        const older = { ...a, shown: ["a", "b", "a", "c", "b"] };
        const newer = { ...a, shown: [...older.shown, "c", "a"] };
        expect(mergeStudy(emptyStudy(), older)).toEqual(older);
        expect(mergeStudy(older, newer)).toEqual(newer);
        expect(mergeStudy(newer, older)).toEqual(newer);
        const other = { ...a, shown: ["b", "a", "d", "a"] };
        const merged = mergeStudy(newer, other);
        expect(merged.shown).toEqual(["a", "b", "a", "d", "c", "b", "c", "a"]);
        expect(mergeStudy(other, newer)).toEqual(merged);
        expect(mergeStudy(merged, other)).toEqual(merged);
        expect(mergeStudy(merged, newer)).toEqual(merged);
    });

    it("merges the same card seen in distinct rounds across devices in time order after the legacy history", () => {
        const round = (at: number, shown: string[]) => ({ ...result("Apples", "A0", at), unit: "Fruit", shown });
        const first = round(4000, ["c1", "c2"]);
        const second = round(5000, ["c2", "c1"]);
        const third = round(6000, ["c1", "c2"]);
        const left = { ...a, results: [...a.results, first, third], shown: [...a.shown, ...first.shown, ...third.shown] };
        const right = { ...a, results: [...a.results, first, second], shown: [...a.shown, ...first.shown, ...second.shown] };
        const merged = mergeStudy(left, right);
        expect(merged.results).toEqual([...a.results, first, second, third]);
        expect(merged.shown).toEqual([...a.shown, ...first.shown, ...second.shown, ...third.shown]);
        expect(mergeStudy(right, left)).toEqual(merged);
        expect(mergeStudy(merged, right)).toEqual(merged);
        expect(readProgressFile(progressFile(merged, NOON))).toEqual(merged);
    });

    it("keeps distinct results and exam attempts recorded in the same millisecond", () => {
        const other = {
            ...a, results: [{ ...a.results[0], right: false }],
            exams: [{ ...a.exams![0], answers: [{ id: "q2", topic: "Pears", right: false }] }],
        };
        const merged = mergeStudy(a, other);
        expect(merged.results).toHaveLength(3);
        expect(merged.exams).toHaveLength(2);
        expect(mergeStudy(other, a)).toEqual(merged);
        expect(mergeStudy(merged, other)).toEqual(merged);
    });

    it("preserves repeated entries inside one export without adding them again on reimport", () => {
        const entry = { ...a.results[0], shown: ["c1", "c2"] };
        const study = { ...a, results: [entry, entry], shown: [...entry.shown, ...entry.shown] };
        const restored = mergeStudy(emptyStudy(), study);
        expect(restored).toEqual(study);
        expect(mergeStudy(restored, study)).toEqual(study);
    });
});

it("preserves identical answers on separate devices and deduplicates their repeats", () => {
    const device = (id: string) => ({
        ...a, results: [{ ...a.results[0], eventId: id }], exams: [{ ...a.exams![0], eventId: id }],
    });
    const x = device("a".repeat(32));
    const y = device("b".repeat(32));
    const both = mergeStudy(x, y);
    expect(both.results).toHaveLength(2);
    expect(both.exams).toHaveLength(2);
    expect(mergeStudy(both, x)).toEqual(both);
    expect(readProgressFile(progressFile(device(""), NOON))).toBeNull();
});
