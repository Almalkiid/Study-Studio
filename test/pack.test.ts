import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { checkPack, joinPacks, readPackFile, type Card, type Pack } from "../src/core/pack";

// Card packs are never in the repository: set PACKS_DIR to the private packs folder to run the pack-content tests
const packsDir = process.env.PACKS_DIR && existsSync(process.env.PACKS_DIR) ? process.env.PACKS_DIR : "";
const readPacks = (): Pack[] => readdirSync(packsDir).filter((f) => f.endsWith(".json")).sort()
    .map((f) => JSON.parse(readFileSync(join(packsDir, f), "utf8")) as Pack);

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
    it("accepts a card with a picture, and reports a bad one", () => {
        const p = valid();
        p.topics[0].cards[0].picture = { shape: "flow", labels: ["One", "Two", "Three"] };
        expect(checkPack(p)).toEqual([]);
        p.topics[0].cards[0].picture = { shape: "timeline", labels: ["One", "Two"] };
        expect(checkPack(p)).toEqual(["a1: a timeline picture needs 3 labels"]);
    });
    it("reports a blank set by the pack", () => {
        const p = valid();
        p.topics[0].cards[0].blank = 0;
        expect(checkPack(p)).toEqual(["a1: blank is set by the app, not the pack"]);
    });
    it.runIf(packsDir !== "")("passes every pack in PACKS_DIR, and keeps topics unique across them", () => {
        const packs = readPacks();
        expect(packs.length).toBeGreaterThan(1);
        for (const pack of packs) expect(checkPack(pack)).toEqual([]);
        const keys = packs.flatMap((pk) => pk.topics.map((t) => `${t.unit}\n${t.topic}`));
        expect(new Set(keys).size).toBe(keys.length);
        const read = readPackFile(JSON.stringify(packs));
        expect("pack" in read).toBe(true);
    });
});

describe("opening a pack file", () => {
    const other = (): Pack => ({ subject: "CIA Part 2", source: "HOCK", topics: [{ ...topic("Plums", "m"), unit: "Study Unit 2: Fruit" }] });
    it("reads one pack or a list of packs and joins them", () => {
        expect(readPackFile(JSON.stringify(valid()))).toEqual({ pack: valid() });
        const joined = readPackFile(JSON.stringify([valid(), other()]));
        expect(joined).toEqual({ pack: { subject: "CIA Part 2", source: "HOCK", topics: [...valid().topics, ...other().topics] } });
        expect(joinPacks([valid(), other()]).source).toBe("HOCK");
    });
    it("refuses a pack with problems, a mix of subjects, or a topic twice", () => {
        const bad = valid();
        bad.topics[0].cards[0].answer = 5;
        expect(readPackFile(JSON.stringify(bad))).toEqual({ problem: "a1: answer is not one of the choices" });
        expect(readPackFile(JSON.stringify([valid(), { ...other(), subject: "CIA Part 3" }]))).toEqual({ problem: "Every pack in the file must be the same subject." });
        expect(readPackFile(JSON.stringify([valid(), valid()]))).toEqual({ problem: "Apples is in the file twice." });
    });
    it("refuses JSON that is not a pack", () => {
        const notPack = { problem: "That is not a study pack." };
        expect(readPackFile("not json")).toEqual(notPack);
        expect(readPackFile("42")).toEqual(notPack);
        expect(readPackFile("[]")).toEqual(notPack);
        expect(readPackFile(JSON.stringify({ subject: "X", topics: [{ unit: "u" }] }))).toEqual(notPack);
        expect(readPackFile(JSON.stringify({ subject: "X", topics: [{ unit: "u", topic: "t", cards: [{}] }] }))).toEqual(notPack);
        const noChoices = valid();
        delete (noChoices.topics[0].cards[0] as Partial<Card>).choices;
        expect(readPackFile(JSON.stringify(noChoices))).toEqual(notPack);
    });
    it("explains a malformed picture instead of failing", () => {
        const p = valid() as unknown as { topics: { cards: Record<string, unknown>[] }[] };
        p.topics[0].cards[0].picture = 5;
        expect(readPackFile(JSON.stringify(p))).toEqual({ problem: "a1: picture labels must be words" });
    });
    it("refuses a card id used in two packs of one file", () => {
        const second = { ...other(), topics: [{ ...topic("Plums", "a"), unit: "Study Unit 2: Fruit" }] };
        expect(readPackFile(JSON.stringify([valid(), second]))).toEqual({ problem: "a1: id used twice" });
    });
});

// Question banks are never in the repository: set BANK_FILE to a Test Prep Studio backup to run this
const bankFile = process.env.BANK_FILE ?? "";
it.runIf(existsSync(bankFile) && packsDir !== "")("names every topic exactly as the bank does", () => {
    const { bank } = JSON.parse(readFileSync(bankFile, "utf8")) as { bank: { questions: { unit: string; topic: string }[] } };
    const known = new Set(bank.questions.map((q) => `${q.unit}\n${q.topic}`));
    const packs = readPacks();
    expect(packs.flatMap((pk) => pk.topics).filter((t) => !known.has(`${t.unit}\n${t.topic}`)).map((t) => t.topic)).toEqual([]);
});
