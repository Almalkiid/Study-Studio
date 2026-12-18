import { describe, expect, it } from "vitest";
import { courses } from "../src/subjects";
import { experiments, simulate, simulationFor, sourcePieces } from "../src/core/simulations";

describe("lesson simulations", () => {
    it("matches every built-in concept to its own model", () => {
        const topics = Object.values(courses).flatMap((c) => c.pack.topics);
        expect(topics).toHaveLength(12);
        const models = topics.map(simulationFor);
        expect(models.every(Boolean)).toBe(true);
        expect(new Set(models).size).toBe(12);
    });

    for (const [id, model] of Object.entries(experiments)) {
        it(`checks bounds and has a reachable non-default target for ${id}`, () => {
            const initial = model.controls.map((dial) => dial.initial);
            expect(simulate(model, initial).solved).toBe(false);
            expect(() => simulate(model, [])).toThrow(RangeError);
            let inputs: number[][] = [[]];
            model.controls.forEach(({ min, max, step }, i) => {
                for (const invalid of [NaN, Infinity, min - 1, max + 1, min + step / 2]) {
                    expect(() => simulate(model, initial.map((x, j) => i === j ? invalid : x))).toThrow(RangeError);
                }
                inputs = inputs.flatMap((values) => Array.from({ length: (max - min) / step + 1 },
                    (_, n) => [...values, min + n * step]));
            });
            const readings = inputs.map((values) => simulate(model, values));
            expect(readings.some((r) => r.solved)).toBe(true);
            expect(JSON.stringify(readings)).not.toMatch(/NaN|Infinity|null|undefined/);
        });
    }

    it("changes the mean without changing the median, and compares two different ranges", () => {
        const outlier = experiments["statistics/1/1"];
        expect(simulate(outlier, [18])).toMatchObject({ left: ["Mean", "8 min"], right: ["Median", "6 min"], solved: true });
        expect(simulate(outlier, [28]).right).toEqual(["Median", "6 min"]);
        expect(simulate(experiments["statistics/1/2"], [12])).toMatchObject({ right: ["Range B", "8"], solved: true });
    });

    it("uses the denominator, complement, independent replacement and subgroup weights correctly", () => {
        expect(simulate(experiments["statistics/1/3"], [15]).right[1]).toBe("40%");
        expect(simulate(experiments["statistics/2/1"], [8]).left[1]).toBe("0%");
        expect(simulate(experiments["statistics/2/2"], [3]).right[1]).toBe("25%");
        expect([0, 5, 10].map((n) => simulate(experiments["statistics/2/3"], [n]).right[1])).toEqual(["20%", "50%", "80%"]);
    });

    it("distinguishes signed displacement and velocity from distance and speed", () => {
        expect(simulate(experiments["physics/1/1"], [8])).toMatchObject({ left: ["Distance", "14 m"], right: ["Displacement", "-2 m"] });
        expect(simulate(experiments["physics/1/2"], [12])).toMatchObject({ left: ["Avg. speed", "6 m/s"], right: ["Avg. velocity", "0 m/s"] });
        expect(simulate(experiments["physics/1/3"], [-4]).right[1]).toBe("-2 m/s²");
    });

    it("balances forces, applies F/m, and uses third-law pairs acting on separate masses", () => {
        expect(simulate(experiments["physics/2/1"], [7]).left[1]).toBe("0 N");
        expect(simulate(experiments["physics/2/2"], [4, -6]).left[1]).toBe("-1.5 m/s²");
        expect(simulate(experiments["physics/2/3"], [120])).toMatchObject({ left: ["30 kg", "-4 m/s²"], right: ["60 kg", "+2 m/s²"] });
    });

    it("uses illustrative audit models only when relevant and never interprets imported formulas", () => {
        const imported = (topic: string) => simulationFor({ unit: "Demo", topic, cards: [] });
        expect(imported("Sampling risk")).toBe(experiments.sampling);
        expect(imported("Designing internal controls")).toBe(experiments.controls);
        expect(imported("Audit documentation")).toBeUndefined();
        expect(simulate(experiments.controls, [85]).right[1]).toBe("3");
        expect(simulate(experiments.sampling, [21]).solved).toBe(false);
        expect(simulate(experiments.sampling, [22]).solved).toBe(true);
    });

    it("builds a recall exercise with the original explanation and excludes question cards", () => {
        const cards = courses.statistics.pack.topics[0].cards;
        const example = { ...cards[0], why: "Start with words, preserve their order, then put them back together." };
        expect(sourcePieces(example).join(" ")).toBe(example.why);
        const book = { ...example, id: "book/abc/1/2/idea/1", why: "Line 2 · Think of an example." };
        expect(sourcePieces(book).join(" ")).toBe(book.prompt);
        expect(sourcePieces(cards.find((c) => c.kind !== "explain")!)).toEqual([]);
    });
});
