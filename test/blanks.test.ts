import { describe, expect, it } from "vitest";

import { blankCard, blankDrawing, keywords, seenBlanks, stableHash } from "../src/core/blanks";
import { cardImage, type Card, type TopicPack } from "../src/core/pack";
import { emptyStudy, stageRound } from "../src/core/rounds";

const svg = (a: string, b: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80">`
    + `<text x="10" y="20">Plant <tspan font-weight="900" fill="#2fb35b">${a}</tspan> first</text>`
    + `<text x="10" y="50">then <tspan font-weight="900" fill="#e8870e">${b}</tspan> daily</text></svg>`;
const explain = (id: string, image?: string): Card =>
    ({ id, kind: "explain", prompt: `Idea ${id}`, why: "", choices: ["Got it", "Say more"], answer: 0, image });
const ask = (id: string, angle = false): Card =>
    ({ id, kind: "pick", prompt: `Question ${id}`, why: "Because.", choices: ["a", "b", "c"], answer: 0, angle });
const garden: TopicPack = {
    unit: "Study Unit 1: Garden", topic: "Seeds",
    cards: [ask("g1"), explain("e1", svg("seeds", "water")), explain("e2", svg("light", "soil")), ask("g2"),
        ask("a1", true), ask("a2", true)],
};

describe("fill-the-blank pictures", () => {
    it("reads highlighted caption words once, in order", () => {
        expect(keywords(svg("seeds", "water"))).toEqual(["seeds", "water"]);
        expect(keywords(svg("Seeds", "seeds"))).toEqual(["Seeds"]);
        expect(keywords(svg("§", "water"))).toEqual(["water"]);
    });

    it("hides exactly one word and keeps the drawing plain", () => {
        const out = blankDrawing(svg("seeds", "water"), "water");
        expect(out).toContain(">_____</tspan>");
        expect(out).toContain(">seeds</tspan>");
        expect(cardImage({ ...ask("x#blank"), image: out })).toBe(out);
        expect(cardImage({ ...ask("x"), image: out })).toBeUndefined();
    });

    it("builds a stable question whose answer is the hidden word", () => {
        const card = blankCard(garden, garden.cards[1])!;
        expect(card.id).toBe("e1#blank");
        const word = ["seeds", "water"][stableHash("e1") % 2];
        expect(card.choices[card.answer]).toBe(word);
        expect(card.choices).toHaveLength(3);
        expect(new Set(card.choices).size).toBe(3);
        expect(card.choices.filter((c) => c !== word).every((c) => c === "light" || c === "soil")).toBe(true);
        expect(card.image).toContain(">_____</tspan>");
        expect(blankCard(garden, garden.cards[1])).toEqual(card);
    });

    it("needs two other words in the topic", () => {
        const lonely = { ...garden, cards: [explain("e1", svg("seeds", "water")), explain("e3")] };
        expect(blankCard(lonely, lonely.cards[0])).toBeUndefined();
        expect(blankCard(garden, garden.cards[0])).toBeUndefined();
    });

    it("only offers drawings the learner has seen", () => {
        expect(seenBlanks(garden, [])).toEqual([]);
        expect(seenBlanks(garden, ["e2"]).map((c) => c.id)).toEqual(["e2#blank"]);
    });

    it("ends a review round with a picture question after a drawing was seen", () => {
        const now = Date.UTC(2026, 0, 10);
        const study = {
            ...emptyStudy(), shown: ["g1", "e1", "e2", "g2"],
            results: [{ topic: "Seeds", unit: garden.unit, questionId: "q1", right: true, sure: true, at: now - 1000, shown: ["g1", "e1", "e2", "g2"] }],
        };
        const round = stageRound(garden, null, study, now);
        expect(round.mode).toBe("review");
        expect(round.cards.at(-1)!.id).toMatch(/#blank$/);
        expect(stageRound(garden, null, emptyStudy(), now).cards.some((c) => c.id.endsWith("#blank"))).toBe(false);
    });
});
