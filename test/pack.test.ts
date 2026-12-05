import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { checkPack, type Card, type Pack } from "../src/core/pack";
import unit14 from "../packs/cia-part-2-unit-14.json";

const card = (id: string, more: Partial<Card> = {}): Card =>
    ({ id, kind: "pick", prompt: "Which?", choices: ["A", "B"], answer: 0, why: "Because.", ...more });
const topic = (name: string, prefix: string) => ({
    unit: "Study Unit 1: Fruit", topic: name,
    cards: [
        ...[1, 2].map((i) => card(`${prefix}${i}`, { kind: "explain" })),
        ...[3, 4].map((i) => card(`${prefix}${i}`)),
        ...[5, 6].map((i) => card(`${prefix}${i}`, { kind: "explain", angle: true })),
        ...[7, 8].map((i) => card(`${prefix}${i}`, { angle: true })),
    ],
});
const valid = (): Pack => ({ subject: "CIA Part 2", topics: [topic("Apples", "a"), topic("Pears", "p")] });

describe("checking a card pack", () => {
    it("accepts a valid pack", () => {
        expect(checkPack(valid())).toEqual([]);
    });
    it("reports a card id used twice", () => {
        const p = valid();
        p.topics[1].cards[0].id = "a1";
        expect(checkPack(p)).toEqual(["a1: id used twice"]);
    });
    it("reports an answer that is not one of the choices", () => {
        const p = valid();
        p.topics[0].cards[0].answer = 2;
        expect(checkPack(p)).toEqual(["a1: answer is not one of the choices"]);
    });
    it("reports a topic with too few explanations to open a new round", () => {
        const p = valid();
        p.topics[0].cards.splice(0, 1);
        expect(checkPack(p)).toEqual(["Apples: needs 2 explanations, has 1"]);
    });
    it("reports a topic with too few question cards from another angle", () => {
        const p = valid();
        p.topics[0].cards.splice(7, 1);
        expect(checkPack(p)).toEqual(["Apples: needs 2 angle questions, has 1"]);
    });
    it("reports a myth card whose choices are not Myth and Fact", () => {
        const p = valid();
        p.topics[0].cards[2].kind = "myth";
        expect(checkPack(p)).toEqual(["a3: a myth card's choices are Myth, Fact"]);
    });
    it("reports text too long for a phone card", () => {
        const p = valid();
        p.topics[0].cards[0].why = "x".repeat(241);
        expect(checkPack(p)).toEqual(["a1: why is over 240 characters"]);
    });
    it("passes the Unit 14 pack", () => {
        expect(checkPack(unit14)).toEqual([]);
    });
});

// Question banks are never in the repository: set BANK_FILE to a Test Prep Studio backup to run this
const bankFile = process.env.BANK_FILE ?? "";
it.runIf(existsSync(bankFile))("names every topic exactly as the bank does", () => {
    const { bank } = JSON.parse(readFileSync(bankFile, "utf8")) as { bank: { questions: { unit: string; topic: string }[] } };
    const known = new Set(bank.questions.map((q) => `${q.unit}\n${q.topic}`));
    expect((unit14 as Pack).topics.filter((t) => !known.has(`${t.unit}\n${t.topic}`)).map((t) => t.topic)).toEqual([]);
});
