import { describe, expect, it } from "vitest";

import { bridgeTopics, flashcardNote, flashReport, practiceFile, prepReport, recallCards,
    studioNeedsWork, studioSummary } from "../src/core/bridges";
import { emptyStudy } from "../src/core/rounds";
import { latestSnapshots, recordSignals, type Signal } from "../src/core/signals";
import { courses } from "../src/subjects";

const { pack, bank } = courses.statistics;
const lessons = pack.topics;
const { unit, topic } = lessons[0];
const stamp = (time: number) => new Date(time).toISOString();
const card = (index: number) => flashcardNote([recallCards(lessons)[index]]).trim().split("\n")[2];
const schedule = (state = 2, at = 100, suffix = "") =>
    `<!--SR:!fsrs,${stamp(at + 86_400_000)},1,2.1,4,${state},5,1,0,${stamp(at)}${suffix}-->`;
const note = (...lines: string[]) => ["#flashcards", "", ...lines].join("\r\n");
const parse = (...lines: string[]) => flashReport(note(...lines), lessons, 1000);
const saved = (history: Signal[], at: number, state = 3) => recordSignals(history,
    parse(card(0), schedule(state, at)).rows, 3000 + at, () => at.toString(16).padStart(32, "0"));

describe("Flashcard Studio review evidence", () => {
    it("reads the fixed FSRS-6 and FSRS-7 fields on either line and reports observed cards only", () => {
        const report = parse(
            card(0) + " " + schedule(2, 90, ",id=abc123,leech") + " ^block",
            card(1), schedule(3, 120, ",f7=5:1:2.1:4:5:120,id=mc"),
            card(2), schedule(2, 200), card(3),
            card(4), schedule(1, 130, ",flag=4"),
        );
        expect(report.skipped).toBe(1);
        expect(report.rows[0]).toEqual({
            kind: "flash", unit, topic, attempted: 3, correct: null, unsure: 0, flagged: 2, observedAt: 200,
        });
        expect(report.rows[1]).toMatchObject({ attempted: 1, flagged: 0, observedAt: 130 });
        expect(report.rows.map(studioNeedsWork)).toEqual([true, false]);
        expect(studioSummary(report.rows[0])).toMatch(/3 reviewed cards · 2 relearning/);
        expect(JSON.stringify(report)).not.toContain("abc123");
        expect(JSON.stringify(report)).not.toContain(lessons[0].cards[2].prompt);
    });
    it("ignores duplicates, suspended, changed, malformed, new and unsupported schedules", () => {
        const report = parse(
            card(0), schedule(), card(0), schedule(3),
            card(1), schedule(2, 100, ",susp"),
            card(2) + " revised", schedule(),
            card(3), schedule().replace(",2.1,", ",nan,"),
            card(4), "<!--SR:!fsrs,-,0,0,0,0,0,0,0,-->",
            card(5), "<!--SR:!2026-03-30,5,250-->",
            card(6), schedule(2, 1001),
            card(7), schedule(2, 100, "!fsrs,invalid"),
            card(8), schedule(3),
        );
        expect(report.skipped).toBe(9);
        expect(report.rows).toHaveLength(1);
        expect(report.rows[0]).toMatchObject({ topic: lessons[2].topic, attempted: 1 });
    });
    it("cannot match by topic alone, across units with identical text, in a fence or without the original tag", () => {
        const input = note(card(0), schedule());
        expect(() => flashReport(input, courses.physics.pack.topics)).toThrow(/No reviewed/);
        expect(() => flashReport(input, [...lessons, { ...lessons[0], unit: "Elsewhere" }])).toThrow(/No reviewed/);
        expect(() => parse("~~~", card(0), schedule(), "~~~")).toThrow(/No reviewed/);
        expect(() => flashReport(input.replace("#flashcards", ""), lessons)).toThrow(/#flashcards/);
        expect(() => parse(card(0), schedule(2, 100, ",susp"))).toThrow(/No reviewed/);
    });
});

describe("Learner-approved snapshots", () => {
    it("keeps one current snapshot per topic and source, prevents duplicate and stale updates", () => {
        const original = saved([], 100);
        expect(saved(original, 100)).toBe(original);
        const second = saved(original, 200, 2);
        expect(saved(second, 100)).toBe(second);
        expect(latestSnapshots([...second].reverse())).toEqual([second[1]]);
        const test = { kind: "test" as const, unit, topic, attempted: 1, correct: 1, unsure: 1, observedAt: 300 };
        const signals = recordSignals(second, [test], 4000, () => "a".repeat(32));
        expect(studioSummary(test)).toMatch(/1\/1 correct on first try/);
        expect(latestSnapshots(signals)).toHaveLength(2);
        expect(bridgeTopics(pack, bank, { ...emptyStudy(), signals: second })[0].needsWork).toBe(false);
        expect(bridgeTopics(pack, bank, { ...emptyStudy(), signals })[0].needsWork).toBe(true);
    });
    it("uses the time of evidence instead of the file open time for practice suggestions", () => {
        const signals = saved([], 110);
        const current = { ...emptyStudy(), signals };
        expect(bridgeTopics(pack, bank, current)[0].needsWork).toBe(true);
        const check = { unit, topic, questionId: bank.questions[0].id, at: 120, right: true, sure: true };
        expect(bridgeTopics(pack, bank, { ...current, results: [check] })[0].needsWork).toBe(false);
        expect(bridgeTopics(pack, bank, { ...current, results: [{ ...check, at: 90 }] })[0].needsWork).toBe(true);
        expect(current.results).toHaveLength(0);
    });
    it("does not give an invalid future Test Prep answer indefinite priority", () => {
        const file = practiceFile(bank, lessons)!;
        const q = file.bank.questions[0];
        file.progress.attempts = [{ id: q.id, chosen: q.answer, right: true, sure: true, at: 101 }];
        expect(() => prepReport(JSON.stringify(file), bank, lessons, 100)).toThrow(/No first/);
    });
});
