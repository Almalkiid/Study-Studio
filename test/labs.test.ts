import { describe, expect, it } from "vitest";
import { cart, waitTimes } from "../src/core/labs";

describe("statistics lab", () => {
    it("moves the mean one fifth of the change and leaves the middle wait alone", () => {
        expect(waitTimes(8)).toEqual({ values: [4, 5, 6, 7, 8], sum: 30, mean: 6, median: 6 });
        for (let last = 8; last <= 28; last++) {
            expect(waitTimes(last).mean).toBeCloseTo(6 + (last - 8) / 5);
            expect(waitTimes(last).median).toBe(6);
        }
        expect(waitTimes(23).mean).toBe(9);
    });

    it("keeps the last wait within the chart", () => {
        for (const last of [7, 8.5, 29, NaN]) expect(() => waitTimes(last)).toThrow(RangeError);
    });
});

describe("physics lab", () => {
    it("reverses acceleration with net force, and halves it when mass doubles", () => {
        expect(cart(6, 2)).toEqual({ acceleration: 3, direction: "right" });
        expect(cart(-6, 2)).toEqual({ acceleration: -3, direction: "left" });
        expect(cart(6, 4).acceleration).toBe(1.5);
        expect(cart(0, 3)).toEqual({ acceleration: 0, direction: "none" });
        expect(cart(1, 3).acceleration).toBe(1 / 3);
    });

    it("rejects invalid parameters", () => {
        for (const mass of [0, 7, NaN]) expect(() => cart(6, mass)).toThrow(RangeError);
        for (const force of [-13, 13, Infinity]) expect(() => cart(force, 2)).toThrow(RangeError);
    });
});
