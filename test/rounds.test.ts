import { describe, expect, it } from "vitest";

import type { Card, Pack } from "../src/core/pack";
import { emptyStudy, finishRound, nextRound, pickCheck, roundsToday, type Study, topicState } from "../src/core/rounds";
import type { Bank, Question } from "../src/core/types";

const DAY = 86_400_000;
const NOON = new Date(2026, 11, 5, 12).getTime();
const UNIT = "Study Unit 1: Fruit";
const cards = (prefix: string): Card[] => [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({
    id: `${prefix}${i}`, kind: "pick", prompt: "?", choices: ["A", "B"], answer: 0, why: ".", angle: i > 4 ? true : undefined,
}));
const pack: Pack = { subject: "Test", topics: ["Apples", "Pears"].map((topic) => ({ unit: UNIT, topic, cards: cards(topic[0]) })) };
const question = (topic: string, i: number): Question => ({
    id: `${topic}${i}`, section: "S", topic, unit: UNIT, text: "?", options: ["A", "B"], answer: 0, explanation: ".",
});
const bank: Bank = { name: "Test", sections: [{ name: "S", weight: 1 }], questions: [0, 1, 2].flatMap((i) => [question("Apples", i), question("Pears", i)]) };
const first = () => () => 0;

/** Plays one round: the cards it shows, then the check answered as given. */
function play(study: Study, right: boolean, sure: boolean, at: number): Study {
    const round = nextRound(pack, bank, study, at, first())!;
    return finishRound(study, round, { topic: round.topic.topic, questionId: round.question!.id, right, sure, at });
}

describe("choosing the next round", () => {
    it("starts with the first topic's four normal cards and one of its questions", () => {
        const round = nextRound(pack, bank, emptyStudy(), NOON, first())!;
        expect(round.mode).toBe("new");
        expect(round.topic.topic).toBe("Apples");
        expect(round.cards.map((c) => c.id)).toEqual(["A1", "A2", "A3", "A4"]);
        expect(round.question?.topic).toBe("Apples");
    });
    it("right and sure moves on to a new topic", () => {
        const round = nextRound(pack, bank, play(emptyStudy(), true, true, NOON), NOON, first())!;
        expect([round.topic.topic, round.mode]).toEqual(["Pears", "new"]);
    });
    it("right but unsure gives two cards from another angle on the same topic, and a different question", () => {
        const study = play(emptyStudy(), true, false, NOON);
        const round = nextRound(pack, bank, study, NOON, first())!;
        expect([round.topic.topic, round.mode]).toEqual(["Apples", "angle"]);
        expect(round.cards.map((c) => c.id)).toEqual(["A5", "A6"]);
        expect(round.question?.id).not.toBe(study.results[0].questionId);
    });
    it("one wrong answer also gives another angle, and the next one shows angle cards not seen yet", () => {
        let study = play(emptyStudy(), false, true, NOON);
        expect(nextRound(pack, bank, study, NOON, first())!.cards.map((c) => c.id)).toEqual(["A5", "A6"]);
        study = play(study, true, false, NOON + 1);
        expect(nextRound(pack, bank, study, NOON + 2, first())!.cards.map((c) => c.id)).toEqual(["A7", "A8"]);
    });
    it("two wrong answers in a row mark the topic weak and move on", () => {
        const study = play(play(emptyStudy(), false, true, NOON), false, true, NOON + 1);
        expect(topicState(study, "Apples", NOON + 2)).toBe("weak");
        expect(nextRound(pack, bank, study, NOON + 2, first())!.topic.topic).toBe("Pears");
    });
    it("a known topic comes back for review three days later, before anything else", () => {
        const study = play(emptyStudy(), true, true, NOON);
        expect(topicState(study, "Apples", NOON + 2 * DAY)).toBe("known");
        expect(topicState(study, "Apples", NOON + 3 * DAY)).toBe("due");
        const round = nextRound(pack, bank, study, NOON + 3 * DAY, first())!;
        expect([round.topic.topic, round.mode, round.cards.length]).toEqual(["Apples", "review", 2]);
    });
    it("offers a weak topic again once the others are done", () => {
        let study = play(play(emptyStudy(), false, true, NOON), false, true, NOON + 1);
        study = play(study, true, true, NOON + 2);
        expect(nextRound(pack, bank, study, NOON + 3, first())!.topic.topic).toBe("Apples");
    });
    it("has nothing to offer when every topic is known and none is due", () => {
        const study = play(play(emptyStudy(), true, true, NOON), true, true, NOON + 1);
        expect(nextRound(pack, bank, study, NOON + 2, first())).toBeNull();
    });
    it("leaves out a topic the bank has no questions for", () => {
        const pearsOnly: Bank = { ...bank, questions: bank.questions.filter((q) => q.topic === "Pears") };
        expect(nextRound(pack, pearsOnly, emptyStudy(), NOON, first())!.topic.topic).toBe("Pears");
    });
    it("gives a round without a question when no bank is loaded", () => {
        expect(nextRound(pack, null, emptyStudy(), NOON, first())!.question).toBeNull();
    });
});

describe("choosing the check question", () => {
    it("picks a question not used before", () => {
        const study = play(emptyStudy(), true, false, NOON);
        expect(pickCheck(bank, pack.topics[0], study, first())?.id).toBe("Apples1");
    });
    it("reuses the one used longest ago when all have been used", () => {
        let study = emptyStudy();
        for (let i = 0; i < 3; i++) study = play(study, true, false, NOON + i);
        expect(pickCheck(bank, pack.topics[0], study, first())?.id).toBe("Apples0");
    });
    it("finds nothing for a topic the bank does not have", () => {
        expect(pickCheck({ ...bank, questions: [] }, pack.topics[0], emptyStudy())).toBeNull();
    });
});

describe("counting today's rounds", () => {
    it("counts rounds finished today, by the local day", () => {
        const study = play(play(emptyStudy(), true, true, NOON - DAY), true, false, NOON);
        expect(roundsToday(study, NOON)).toBe(1);
        expect(roundsToday(study, new Date(2026, 11, 5, 23, 59).getTime())).toBe(1);
        expect(roundsToday(study, new Date(2026, 11, 6, 0, 1).getTime())).toBe(0);
    });
});
