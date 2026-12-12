import { describe, expect, it } from "vitest";

import type { Card, Pack } from "../src/core/pack";
import type { Picture } from "../src/core/picture";
import { emptyStudy, finishRound, nextRound, pickCheck, pictureCard, roundsToday, stageRound, type Study, topicState } from "../src/core/rounds";
import type { Bank, Question } from "../src/core/types";

const DAY = 86_400_000;
const NOON = new Date(2026, 11, 5, 12).getTime();
const UNIT = "Study Unit 1: Fruit";
// Per topic: 1–2 explain and 3–4 pick as normal cards, 5–6 explain and 7–8 pick as angle cards. Questions come first in the
// pack on purpose, to show that a round still opens with its explanations.
const cards = (prefix: string): Card[] => [3, 1, 4, 2, 7, 5, 8, 6].map((i) => ({
    id: `${prefix}${i}`, kind: [1, 2, 5, 6].includes(i) ? "explain" : "pick", prompt: "?", choices: ["A", "B"], answer: 0, why: ".",
    angle: i > 4 ? true : undefined,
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
    it("opens a new topic with a guess, then its two explanations, then one more question card and one of its questions", () => {
        const round = nextRound(pack, bank, emptyStudy(), NOON, first())!;
        expect(round.mode).toBe("new");
        expect(round.topic.topic).toBe("Apples");
        expect(round.cards.map((c) => c.id)).toEqual(["A3", "A1", "A2", "A4"]);
        expect(round.question?.topic).toBe("Apples");
    });
    it("right and sure moves on to a new topic", () => {
        const round = nextRound(pack, bank, play(emptyStudy(), true, true, NOON), NOON, first())!;
        expect([round.topic.topic, round.mode]).toEqual(["Pears", "new"]);
    });
    it("right but unsure gives one new explanation and one question card on the same topic, and a different question", () => {
        const study = play(emptyStudy(), true, false, NOON);
        const round = nextRound(pack, bank, study, NOON, first())!;
        expect([round.topic.topic, round.mode]).toEqual(["Apples", "angle"]);
        expect(round.cards.map((c) => c.id)).toEqual(["A5", "A7"]);
        expect(round.question?.id).not.toBe(study.results[0].questionId);
    });
    it("one wrong answer also gives another angle, and the next one shows angle cards not seen yet", () => {
        let study = play(emptyStudy(), false, true, NOON);
        expect(nextRound(pack, bank, study, NOON, first())!.cards.map((c) => c.id)).toEqual(["A5", "A7"]);
        study = play(study, true, false, NOON + 1);
        expect(nextRound(pack, bank, study, NOON + 2, first())!.cards.map((c) => c.id)).toEqual(["A6", "A8"]);
    });
    it("two wrong answers in a row mark the topic weak and move on", () => {
        const study = play(play(emptyStudy(), false, true, NOON), false, true, NOON + 1);
        expect(topicState(study, "Apples", NOON + 2)).toBe("weak");
        expect(nextRound(pack, bank, study, NOON + 2, first())!.topic.topic).toBe("Pears");
    });
    it("a known topic comes back three days later as a review of two question cards, before anything else", () => {
        const study = play(emptyStudy(), true, true, NOON);
        expect(topicState(study, "Apples", NOON + 2 * DAY)).toBe("known");
        expect(topicState(study, "Apples", NOON + 3 * DAY)).toBe("due");
        const round = nextRound(pack, bank, study, NOON + 3 * DAY, first())!;
        expect([round.topic.topic, round.mode]).toEqual(["Apples", "review"]);
        expect(round.cards.map((c) => c.id)).toEqual(["A3", "A4"]);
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

describe("picture questions in a review", () => {
    const FLOW: Picture = { shape: "flow", labels: ["Plan", "Do", "Check"], decoys: ["Guess", "Skip"] };
    const SPLIT: Picture = { shape: "split", labels: ["Left", "Right"] };
    const withPictures = (a1?: Picture, a2?: Picture): Pack => {
        const topics = pack.topics.map((t) => ({ ...t, cards: t.cards.map((c) => ({ ...c })) }));
        const a = topics[0].cards;
        if (a1) Object.assign(a.find((c) => c.id === "A1")!, { picture: a1, page: 7 });
        if (a2) Object.assign(a.find((c) => c.id === "A2")!, { picture: a2 });
        return { ...pack, topics };
    };
    const known = (shown: string[]): Study => ({ ...emptyStudy(), shown,
        results: [{ topic: "Apples", questionId: "Apples0", right: true, sure: true, at: NOON }] });
    const review = (p: Pack, study: Study, random = first()) => stageRound(p.topics[0], bank, study, NOON, random, p.topics.slice(1));

    it("review replaces the second question with a picture question", () => {
        const round = review(withPictures(FLOW), known(["A1", "picseen:A1"]));
        expect(round.mode).toBe("review");
        expect(round.cards.map((c) => c.id)).toEqual(["A3", "pic:A1"]);
        const q = round.cards[1];
        expect(q.kind).toBe("pick");
        expect(q.prompt).toBe("What goes in the blank?");
        expect(q.choices).toHaveLength(3);
        expect(q.choices[q.answer]).toBe(FLOW.labels[q.blank!]);
        expect(q.page).toBe(7);
        expect(q.picture).toEqual(FLOW);
    });
    it("no visible label is offered as a wrong answer", () => {
        for (let k = 0; k < 10; k++) {
            const q = review(withPictures(FLOW), known(["A1", "picseen:A1"]), () => k / 10).cards[1];
            const wrong = q.choices.filter((_, i) => i !== q.answer);
            expect(wrong.some((w) => FLOW.labels.includes(w))).toBe(false);
        }
    });
    it("teaches an unseen picture first", () => {
        expect(review(withPictures(FLOW), known(["A1"])).cards.map((c) => c.id)).toEqual(["A1", "A3"]);
    });
    it("an unseen picture does not hold back the question on a seen one", () => {
        const round = review(withPictures(FLOW, { shape: "flow", labels: ["One", "Two"], decoys: ["Three", "Four"] }), known(["A1", "picseen:A1"]));
        expect(round.cards.map((c) => c.id)).toEqual(["A2", "pic:A1"]);
    });
    it("finishRound records the picture as seen", () => {
        const p = withPictures(FLOW);
        const round = review(p, known(["A1"]));
        const after = finishRound(known(["A1"]), round, { topic: "Apples", questionId: "Apples1", right: true, sure: true, at: NOON });
        expect(after.shown).toContain("picseen:A1");
        expect(after.shown.filter((id) => id === "picseen:A1")).toHaveLength(1);
    });
    it("falls back when fewer than 3 options", () => {
        expect(review(withPictures(SPLIT), known(["A1", "picseen:A1"])).cards.map((c) => c.id)).toEqual(["A3", "A4"]);
    });
    it("takes wrong options from the same position of same-shape pictures in other topics", () => {
        const p = withPictures(SPLIT);
        const pears = p.topics[1].cards;
        Object.assign(pears.find((c) => c.id === "P1")!, { picture: { shape: "split", labels: ["West", "East"] } });
        Object.assign(pears.find((c) => c.id === "P2")!, { picture: { shape: "split", labels: ["North", "South"] } });
        const q = review(p, known(["A1", "picseen:A1"])).cards[1];
        expect(q.id).toBe("pic:A1");
        const wrong = q.choices.filter((_, i) => i !== q.answer).sort();
        expect(wrong).toEqual(q.blank === 0 ? ["North", "West"] : ["East", "South"]);
    });
    it("an unusable picture does not block a usable one", () => {
        const q = review(withPictures(SPLIT, FLOW), known(["A1", "A2", "picseen:A1", "picseen:A2", "pic:A2"])).cards[1];
        expect(q.id).toBe("pic:A2");
    });
    it("asks about the picture asked longest ago", () => {
        const p = withPictures({ ...FLOW }, { shape: "flow", labels: ["One", "Two"], decoys: ["Three", "Four"] });
        expect(pictureCard(p.topics[0], [], known(["picseen:A1", "picseen:A2", "pic:A2", "pic:A1"]), first())?.id).toBe("pic:A2");
    });
    it("never blanks a matrix axis", () => {
        const matrix: Picture = { shape: "matrix", labels: ["X: low → high", "Y: low → high", "a", "b", "c", "d"], decoys: ["e", "f"] };
        for (let k = 0; k < 20; k++) {
            const q = pictureCard(withPictures(matrix).topics[0], [], known(["picseen:A1"]), () => k / 20)!;
            expect(q.blank).toBeGreaterThanOrEqual(2);
        }
    });
    it("leaves new and angle rounds as they were", () => {
        const p = withPictures(FLOW);
        expect(nextRound(p, bank, emptyStudy(), NOON, first())!.cards.map((c) => c.id)).toEqual(["A3", "A1", "A2", "A4"]);
    });
});
