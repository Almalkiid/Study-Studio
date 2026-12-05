import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { checkPack, type Card, type Pack } from "../src/core/pack";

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
    it("reports a page that is not a page number", () => {
        const p = valid();
        p.topics[0].cards[0].page = 0;
        p.topics[0].cards[1].page = 12;
        expect(checkPack(p)).toEqual(["a1: page is not a page number"]);
    });
    it("passes every pack in packs/, and keeps topics unique across them", () => {
        const packs = Object.values(import.meta.glob("../packs/*.json", { eager: true, import: "default" })) as Pack[];
        expect(packs.length).toBeGreaterThan(1);
        for (const pack of packs) expect(checkPack(pack)).toEqual([]);
        const keys = packs.flatMap((pk) => pk.topics.map((t) => `${t.unit}\n${t.topic}`));
        expect(new Set(keys).size).toBe(keys.length);
    });
});

// Question banks are never in the repository: set BANK_FILE to a Test Prep Studio backup to run this
const bankFile = process.env.BANK_FILE ?? "";
it.runIf(existsSync(bankFile))("names every topic exactly as the bank does", () => {
    const { bank } = JSON.parse(readFileSync(bankFile, "utf8")) as { bank: { questions: { unit: string; topic: string }[] } };
    const known = new Set(bank.questions.map((q) => `${q.unit}\n${q.topic}`));
    const packs = Object.values(import.meta.glob("../packs/*.json", { eager: true, import: "default" })) as Pack[];
    expect(packs.flatMap((pk) => pk.topics).filter((t) => !known.has(`${t.unit}\n${t.topic}`)).map((t) => t.topic)).toEqual([]);
});
