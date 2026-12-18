import { describe, expect, it } from "vitest";

import { bridgeTopics, flashcardNote, practiceFile, prepReport, recallCards } from "../src/core/bridges";
import { emptyStudy, type Study } from "../src/core/rounds";
import { readBackup } from "../src/core/session";
import type { Attempt, Question } from "../src/core/types";
import { courses } from "../src/subjects";

const { bank, pack } = courses.statistics;
const lessons = pack.topics;
const [first, second, , , , next] = bank.questions;
const result = (q: Question, right: boolean, sure = true, at = 100): Attempt => ({
    id: q.id, at, chosen: right ? q.answer : (q.answer + 1) % q.options.length, sure, right,
});
const backupWith = (...attempts: Attempt[]) => {
    const file = practiceFile(bank, lessons)!;
    file.progress.attempts = attempts;
    return file;
};
const report = (...attempts: Attempt[]) => prepReport(JSON.stringify(backupWith(...attempts)), bank, lessons);

describe("Flashcard Studio note export", () => {
    it("creates one basic card per practice item without including withheld checks or existing schedules", () => {
        for (const course of Object.values(courses)) {
            const cards = recallCards([...course.pack.topics, ...course.pack.topics]);
            const file = flashcardNote(cards);
            expect(cards).toHaveLength(24);
            expect(file.trim().split("\n\n")).toEqual(["#flashcards", ...cards.map(() => expect.stringMatching(/^[^:]+::[^:]+$/))]);
            expect(file).not.toContain("<!--SR:");
            for (const q of course.bank.questions) expect(file).not.toContain(q.text);
        }
    });
    it("escapes competing delimiters, fences, tags, schedules, links and embedded line breaks", () => {
        const card = lessons[0].cards.find((c) => c.kind !== "explain")!;
        const topic = { ...lessons[0], topic: "[[link]]", cards: [{
            ...card, prompt: "x:::\n#tag \n <!--SR:fake--> ==cloze== **bold** {{cloze}}",
            why: "a\n?\n![](https://example.com/a)",
        }] };
        const note = flashcardNote(recallCards([topic]));
        const lines = note.trim().split("\n");
        expect(lines).toHaveLength(3);
        expect(lines[2].split("::")).toHaveLength(2);
        expect(lines[2]).not.toMatch(/:::|\[|<!--|==|\*\*|\{\{|#tag/);
    });
});

describe("Test Prep Studio v1 interop", () => {
    it("exports a valid, scoped bank with empty assessment history", () => {
        const file = practiceFile(bank, [lessons[0]])!;
        expect(file.bank.questions).toHaveLength(5);
        expect(file.bank.questions.every((q) => q.topic === lessons[0].topic)).toBe(true);
        expect(file.progress.attempts).toEqual([]);
        expect(readBackup(JSON.stringify(file))).toEqual(file);
        expect(practiceFile(bank, [])).toBeNull();
        expect(practiceFile({ ...bank, questions: [first, first] }, lessons)).toBeNull();
    });
    it("recommends missed and unsure topics and clears them after confident checks", () => {
        const study: Study = { ...emptyStudy(), results: [
            { ...first, questionId: first.id, right: true, sure: false, at: 3 },
            { ...next, questionId: next.id, right: true, sure: true, at: 2 },
        ], exams: [{ at: 4, id: "boss", answers: [{ ...next, right: false }] }] };
        expect(bridgeTopics(pack, bank, study).filter((t) => t.needsWork)).toHaveLength(2);
        study.results.push({ ...next, questionId: next.id, right: true, sure: true, at: 5 });
        expect(bridgeTopics(pack, bank, study).filter((t) => t.needsWork).map((t) => t.lesson.topic)).toEqual([first.topic]);
    });
    it("counts first answers once in Test Prep order, keeps confidence and sorts weakest first", () => {
        const scores = report(result(first, true, false), result(first, false, true, 50), result(second, true, true, 104), result(next, false));
        expect(scores.rows).toEqual([
            { unit: next.unit, topic: next.topic, attempted: 1, correct: 0, unsure: 0, observedAt: 100 },
            { unit: first.unit, topic: first.topic, attempted: 2, correct: 2, unsure: 1, observedAt: 104 },
        ]);
        expect(scores.skipped).toBe(0);
        expect(JSON.stringify(scores)).not.toContain(first.text);
    });
    it("skips inconsistent answers, mismatched variants and ambiguous IDs without substituting retests", () => {
        const raw = backupWith(result(first, true), result(second, true), result(next, false));
        const changed = structuredClone(raw);
        changed.bank.questions[0].text = "Other revision";
        changed.bank.questions.push(changed.bank.questions[1]);
        const mixed = prepReport(JSON.stringify(changed), bank, lessons);
        expect(mixed.skipped).toBe(2);
        expect(mixed.rows).toHaveLength(1);
        expect(() => report({ ...result(first, true), right: false }, result(first, true))).toThrow(/No first answers/);
        expect(() => report()).toThrow(/No completed questions/);
        expect(() => prepReport("{}", bank, lessons)).toThrow(/v1/);
        expect(() => prepReport(JSON.stringify(raw), courses.physics.bank, courses.physics.pack.topics)).toThrow(/No first answers/);
    });
});
