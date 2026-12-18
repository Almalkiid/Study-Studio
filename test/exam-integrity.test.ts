import { describe, expect, it } from "vitest";

import { buildMap, examAvailability, pickExam } from "../src/core/map";
import { emptyStudy } from "../src/core/rounds";
import type { Bank, Question } from "../src/core/types";

const questions = (count: number, section = "A", unit = "One"): Question[] =>
    Array.from({ length: count }, (_, i) => ({
        id: `${section}-${unit}-${i}`, section, unit, topic: i % 2 ? "Fruit" : "Trees",
        text: `Question ${i}?`, options: ["A", "B"], answer: 0, explanation: ".",
    }));
const bankOf = (...items: Question[]): Bank => ({
    name: "Test", sections: [{ name: "A", weight: 3 }, { name: "B", weight: 1 }], questions: items,
});
const stop = (bank: Bank, id: string) => buildMap(bank, { subject: "Test", topics: [] }).find((n) => n.id === id)!;
const draw = (bank: Bank, id: string) => pickExam(bank, stop(bank, id), emptyStudy(), () => 0);

describe("complete assessments", () => {
    it("counts only distinct usable questions in the boss's unit and section", () => {
        const four = questions(4);
        const bank = bankOf(...four, four[0], { ...four[1], id: "  " }, { ...four[2], id: "bad", answer: 9 },
            ...questions(5, "B"), ...questions(5, "A", "Two"));
        expect(examAvailability(stop(bank, "boss:One"), bank)).toEqual({ available: 4, required: 5, ready: false });
        expect(draw(bank, "boss:One")).toEqual([]);
        bank.questions.push({ ...four[0], id: "fifth" });
        expect(new Set(draw(bank, "boss:One").map((q) => q.id)).size).toBe(5);
    });

    it("requires 10 or 20 distinct questions in the tower's own world", () => {
        const bank = bankOf(...questions(9), ...questions(25, "B"));
        expect(examAvailability(stop(bank, "tower:A"), bank)).toEqual({ available: 9, required: 10, ready: false });
        expect(draw(bank, "tower:A")).toEqual([]);
        bank.questions.push(...questions(5, "A", "Two"), ...questions(5, "A", "Three"));
        expect(examAvailability(stop(bank, "tower:A"), bank)).toEqual({ available: 19, required: 20, ready: false });
        expect(draw(bank, "tower:A")).toEqual([]);
        bank.questions.push(...questions(1, "A", "Four"));
        expect(draw(bank, "tower:A").length).toBe(20);
    });

    it("rejects a single-question castle and cannot fill a missing place with a duplicate or an unknown section", () => {
        expect(draw(bankOf(...questions(1)), "castle")).toEqual([]);
        const bank = bankOf(...questions(99), ...questions(1, "Unknown"));
        bank.questions.push({ ...bank.questions[0], section: "B" });
        expect(examAvailability(stop(bank, "castle"), bank)).toEqual({ available: 99, required: 100, ready: false });
        expect(draw(bank, "castle")).toEqual([]);
    });

    it("draws 100 unique questions with the configured section proportions", () => {
        const bank = bankOf(...questions(100), ...questions(50, "B"));
        bank.questions.push(...bank.questions);
        bank.sections.push(bank.sections[0]);
        expect(examAvailability(stop(bank, "castle"), bank)).toEqual({ available: 150, required: 100, ready: true });
        const castle = draw(bank, "castle");
        expect(castle.length).toBe(100);
        expect(new Set(castle.map((q) => q.id)).size).toBe(100);
        expect(castle.filter((q) => q.section === "B").length).toBe(25);
    });
});
