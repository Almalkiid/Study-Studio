import { describe, expect, it } from "vitest";

import { blankable, checkPicture, type Picture } from "../src/core/picture";

const DECOYS = "c1: picture decoys must be 2 to 4 new labels of up to 28 characters";

describe("checking a picture", () => {
    it("accepts a valid picture", () => {
        expect(checkPicture("c1", { shape: "split", labels: ["Left", "Right"] })).toEqual([]);
        expect(checkPicture("c1", { shape: "flow", labels: ["One", "Two", "Three"], decoys: ["Four", "Five"] })).toEqual([]);
    });
    it("reports an unknown shape", () => {
        expect(checkPicture("c1", { shape: "oval", labels: ["A", "B"] }))
            .toEqual(["c1: picture shape \"oval\" is not one of split, flow, cycle, timeline, join, layers, matrix"]);
    });
    it("reports a wrong number of labels", () => {
        expect(checkPicture("c1", { shape: "timeline", labels: ["A", "B"] })).toEqual(["c1: a timeline picture needs 3 labels"]);
        expect(checkPicture("c1", { shape: "flow", labels: ["A", "B", "C", "D", "E", "F"] })).toEqual(["c1: a flow picture needs 2 to 5 labels"]);
    });
    it("reports a label over 28 characters", () => {
        expect(checkPicture("c1", { shape: "split", labels: ["x".repeat(29), "Right"] })).toEqual(["c1: picture label is over 28 characters"]);
        expect(checkPicture("c1", { shape: "split", labels: ["x".repeat(28), "Right"] })).toEqual([]);
    });
    it("reports labels that are not words", () => {
        const words = ["c1: picture labels must be words"];
        expect(checkPicture("c1", { shape: "split", labels: ["A", 5] })).toEqual(words);
        expect(checkPicture("c1", { shape: "split", labels: ["A", "   "] })).toEqual(words);
        expect(checkPicture("c1", { shape: "split" })).toEqual(words);
        expect(checkPicture("c1", 5)).toEqual(words);
    });
    it("reports a matrix axis without its direction", () => {
        const cells = ["Watch", "Act now", "Accept", "Insure"];
        expect(checkPicture("c1", { shape: "matrix", labels: ["Impact: low → high", "Likelihood", ...cells] }))
            .toEqual(["c1: a matrix axis label must show its direction with →"]);
        expect(checkPicture("c1", { shape: "matrix", labels: ["Impact: low → high", "Odds: low → high", ...cells] })).toEqual([]);
    });
    it("reports bad decoys", () => {
        const p = (decoys: unknown) => checkPicture("c1", { shape: "split", labels: ["Left", "Right"], decoys });
        expect(p(["Only one"])).toEqual([DECOYS]);
        expect(p(["A", "B", "C", "D", "E"])).toEqual([DECOYS]);
        expect(p(["A", "x".repeat(29)])).toEqual([DECOYS]);
        expect(p(["A", "Left"])).toEqual([DECOYS]);
        expect(p(["A", " "])).toEqual([DECOYS]);
        expect(p("A")).toEqual([DECOYS]);
    });
});

describe("which labels can be blanked", () => {
    it("never a matrix axis", () => {
        expect(blankable({ shape: "matrix", labels: ["a →", "b →", "1", "2", "3", "4"] })).toEqual([2, 3, 4, 5]);
    });
    it("every label of other shapes", () => {
        const flow: Picture = { shape: "flow", labels: ["1", "2", "3", "4"] };
        expect(blankable(flow)).toEqual([0, 1, 2, 3]);
    });
});
