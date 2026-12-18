import { cart, waitTimes } from "./labs";
import type { Card, TopicPack } from "./pack";

interface Dial {
    label: string;
    unit: string;
    min: number;
    max: number;
    initial: number;
    step: number;
}

const dial = (label: string, unit: string, min: number, max: number, initial: number, step = 1): Dial =>
    ({ label, unit, min, max, initial, step });

export type Plot =
    | { kind: "wait"; values: number[]; mean: number; median: number }
    | { kind: "ranges"; high: number }
    | { kind: "ratio"; marked: number; total: number }
    | { kind: "wheel" | "draws"; gold: number }
    | { kind: "comparison"; reference: number; observed: number; limit: number }
    | { kind: "route"; outward: number; back: number; maxBack: number }
    | { kind: "velocity"; final: number }
    | { kind: "push"; left: number; right: number; max: number; mass?: number }
    | { kind: "pair"; force: number };

interface Reading {
    plot: Plot;
    left: [string, string];
    right: [string, string];
    explanation: string;
    solved: boolean;
}

export interface Experiment {
    title: string;
    task: string;
    controls: Dial[];
    evaluate: (x: number, y: number) => Reading;
}

const pct = (share: number) => Number((100 * share).toFixed(1)) + "%";
const signed = (n: number) => n > 0 ? "+" + n : String(n);
const rounded = (n: number) => Number(n.toFixed(2)) === n ? String(n) : "≈ " + n.toFixed(2);

// Simulations live in the trusted registry. Content files cannot supply formulas or control limits.
export const experiments = {
    "statistics/1/1": {
        title: "Move one outlier",
        task: "Five riders wait for buses. Make the mean wait 2 minutes longer than the median.",
        controls: [dial("Longest wait", "min", 8, 28, 8)],
        evaluate(last) {
            const { mean, median, values, sum } = waitTimes(last);
            return {
                plot: { kind: "wait", values, mean, median },
                left: ["Mean", mean + " min"], right: ["Median", median + " min"],
                explanation: `Waits of ${values.join(", ")} min give a mean of ${sum} ÷ 5. The middle wait stays at ${median} min.`,
                solved: mean - median === 2,
            };
        },
    },
    "statistics/1/2": {
        title: "Match the ranges",
        task: "Group A spans 2 to 10. Group B starts at 4. Give both groups the same range.",
        controls: [dial("Highest score in B", "", 8, 16, 15)],
        evaluate(high) {
            return {
                plot: { kind: "ranges", high },
                left: ["Range A", "8"], right: ["Range B", String(high - 4)],
                explanation: `A spans 10 − 2. B spans ${high} − 4. The endpoints alone determine the range.`,
                solved: high - 4 === 8,
            };
        },
    },
    "statistics/1/3": {
        title: "Change the denominator",
        task: "Six people voted yes. Adjust the total so the yes votes account for 40%.",
        controls: [dial("All voters", "", 6, 20, 10)],
        evaluate(total) {
            return {
                plot: { kind: "ratio", marked: 6, total },
                left: ["Yes votes", "6 / " + total], right: ["Share", pct(6 / total)],
                explanation: `Divide six by all ${total} votes, then multiply by 100. Adding more no votes reduces the yes share.`,
                solved: total === 15,
            };
        },
    },
    "statistics/2/1": {
        title: "Design a spinner",
        task: "Eight equal sectors, one fair spin. Make the chance of missing gold exactly 25%.",
        controls: [dial("Gold sectors", "", 0, 8, 3)],
        evaluate(gold) {
            return {
                plot: { kind: "wheel", gold },
                left: ["Other", pct(1 - gold / 8)], right: ["Gold", pct(gold / 8)],
                explanation: `There are ${8 - gold} blue sectors out of 8. The chances of gold and its complement add up to 100%.`,
                solved: gold === 6,
            };
        },
    },
    "statistics/2/2": {
        title: "Draw twice",
        task: "Draw from six tokens at random, replace and mix, then draw again. Make two gold draws a 25% chance.",
        controls: [dial("Gold tokens", "", 0, 6, 2)],
        evaluate(gold) {
            return {
                plot: { kind: "draws", gold },
                left: ["First gold", pct(gold / 6)], right: ["Both gold", pct(gold ** 2 / 36)],
                explanation: `Each row is a first draw and each column a second. ${gold} × ${gold} gives ${gold ** 2} gold pairs among 36 equally likely pairs.`,
                solved: gold === 3,
            };
        },
    },
    "statistics/2/3": {
        title: "Balance a survey",
        task: "A and B are equal in size. In A, 80% walk to school. In B, 20% do. Sample randomly within each. Match the expected walking rate to the school's 50%.",
        controls: [dial("From group A", "of 10", 0, 10, 9)],
        evaluate(a) {
            const rate = 20 + 6 * a;
            return {
                plot: { kind: "comparison", reference: 50, observed: rate, limit: 100 },
                left: ["School", "50%"], right: ["Expected", rate + "%"],
                explanation: `Weight 80% by ${a}/10 and 20% by ${10 - a}/10. An actual sample can still differ by chance.`,
                solved: a === 5,
            };
        },
    },
    "physics/1/1": {
        title: "Trace a walk",
        task: "Walk 6 m to the right and turn back. Finish 2 m left of the start. Predict the total distance first.",
        controls: [dial("Walk back", "m", 0, 10, 2)],
        evaluate(back) {
            return {
                plot: { kind: "route", outward: 6, back, maxBack: 10 },
                left: ["Distance", 6 + back + " m"], right: ["Displacement", signed(6 - back) + " m"],
                explanation: `Add both legs for distance. With right positive, displacement is 6 m minus ${back} m.`,
                solved: 6 - back === -2,
            };
        },
    },
    "physics/1/2": {
        title: "Return to the start",
        task: "A car travels 12 m right and reverses. The trip lasts 4 s. Make average velocity zero while keeping average speed positive.",
        controls: [dial("Reverse distance", "m", 0, 16, 4)],
        evaluate(back) {
            return {
                plot: { kind: "route", outward: 12, back, maxBack: 16 },
                left: ["Avg. speed", (12 + back) / 4 + " m/s"], right: ["Avg. velocity", signed((12 - back) / 4) + " m/s"],
                explanation: `Divide ${12 + back} m of travel and ${signed(12 - back)} m of displacement by the same 4 s. Right is positive.`,
                solved: back === 12,
            };
        },
    },
    "physics/1/3": {
        title: "Change the slope",
        task: "Velocity starts at +4 m/s. Set the velocity after 4 seconds for a constant acceleration of −2 m/s².",
        controls: [dial("Final velocity", "m/s", -8, 12, 8)],
        evaluate(final) {
            return {
                plot: { kind: "velocity", final },
                left: ["Change", signed(final - 4) + " m/s"], right: ["Acceleration", signed((final - 4) / 4) + " m/s²"],
                explanation: `The velocity graph’s slope is the change, ${signed(final - 4)} m/s, divided by 4 s. Crossing zero means reversing direction.`,
                solved: final === -4,
            };
        },
    },
    "physics/2/1": {
        title: "Balance a sled",
        task: "One rope pulls right with 7 N. Adjust the other rope so the moving sled keeps a constant velocity. Ignore friction.",
        controls: [dial("Pull to the left", "N", 0, 14, 3)],
        evaluate(left) {
            const net = 7 - left;
            return {
                plot: { kind: "push", right: 7, left, max: 14 },
                left: ["Net force", signed(net) + " N"], right: ["Acceleration", net === 0 ? "Zero" : net < 0 ? "Left" : "Right"],
                explanation: `Right is positive. Subtract ${left} N from 7 N. With no net force, the sled can still be moving.`,
                solved: net === 0,
            };
        },
    },
    "physics/2/2": {
        title: "Load a cart",
        task: "Set the mass to 4 kg. What net force gives the cart 1.5 m/s² of acceleration to the left?",
        controls: [dial("Total mass", "kg", 1, 6, 2), dial("Net force", "N", -12, 12, 6)],
        evaluate(mass, force) {
            const { acceleration, direction } = cart(force, mass);
            return {
                plot: { kind: "push", right: Math.max(0, force), left: Math.max(0, -force), max: 12, mass },
                left: ["Acceleration", rounded(acceleration) + " m/s²"], right: ["Direction", direction],
                explanation: `Divide ${force} N by ${mass} kg. A negative result points left. With the same force, twice the mass halves the acceleration.`,
                solved: mass === 4 && acceleration === -1.5,
            };
        },
    },
    "physics/2/3": {
        title: "Push apart on ice",
        task: "Two skaters push against each other. Ignore friction. Give the 60 kg skater 2 m/s² of acceleration to the right.",
        controls: [dial("Contact force", "N", 0, 150, 60, 15)],
        evaluate(force) {
            return {
                plot: { kind: "pair", force },
                left: ["30 kg", signed(-force / 30) + " m/s²"], right: ["60 kg", signed(force / 60) + " m/s²"],
                explanation: `The skaters exert equal and opposite forces of ${force} N on each other. Right is positive. Half the mass gives twice the acceleration magnitude.`,
                solved: force === 120,
            };
        },
    },
    sampling: {
        title: "Detect an exception",
        task: "Illustration only. Ten percent of invoices contain errors. Draw uniformly with replacement. Exceed a 90% chance of finding at least one error.",
        controls: [dial("Draws", "", 1, 40, 5)],
        evaluate(n) {
            const miss = 0.9 ** n;
            return {
                plot: { kind: "comparison", reference: 90, observed: (1 - miss) * 100, limit: 100 },
                left: ["Target", ">90%"], right: ["Detection", pct(1 - miss)],
                explanation: `Missing every error has probability 0.9 to the power of ${n}, about ${pct(miss)}. This exercise does not set an audit sample size.`,
                solved: 1 - miss > 0.9,
            };
        },
    },
    controls: {
        title: "Test a preventive control",
        task: "Illustration only. Of 100 requests, 20 lack approval. Adjust the fraction blocked so just three unapproved requests get through.",
        controls: [dial("Blocked share", "%", 0, 100, 50, 5)],
        evaluate(rate) {
            const blocked = rate / 5;
            return {
                plot: { kind: "comparison", reference: 20, observed: 20 - blocked, limit: 20 },
                left: ["Before", "20"], right: ["After", String(20 - blocked)],
                explanation: `The control blocks ${blocked} of 20 unapproved requests. This counts exceptions only. Their potential impact is a separate question.`,
                solved: 20 - blocked === 3,
            };
        },
    },
} satisfies Record<string, Experiment>;

export function simulationFor(topic: TopicPack): Experiment | undefined {
    const prefix = /^(?:statistics|physics)\/[12]\/[123](?=\/)/.exec(topic.cards[0]?.id ?? "")?.[0];
    if (prefix && Object.hasOwn(experiments, prefix)) return experiments[prefix as keyof typeof experiments];
    if (/\bsampling\b/i.test(topic.topic)) return experiments.sampling;
    if (/\b(?:internal controls?|control (?:testing|effectiveness|activities|design)|preventive controls?)\b/i.test(topic.topic)) return experiments.controls;
    return undefined;
}

export function simulate(experiment: Experiment, values: number[]): Reading {
    if (values.length !== experiment.controls.length || experiment.controls.some(({ min, max, step }, i) =>
        !Number.isInteger(values[i]) || values[i] < min || values[i] > max || (values[i] - min) % step !== 0)) {
        throw new RangeError("Outside experiment limits");
    }
    return experiment.evaluate(values[0], values[1]);
}

/** Active recall using only explanation text. Never draw prompts or solutions from the question bank. */
export function sourcePieces(card: Card): string[] {
    if (card.kind !== "explain") return [];
    // Generated books put the excerpt in the prompt and a reflection cue in the feedback.
    const text = card.id.startsWith("book/") ? card.prompt : card.why;
    const words = text.trim().split(/\s+/u);
    const size = Math.max(1, Math.ceil(words.length / 4));
    const pieces: string[] = [];
    for (let i = 0; i < words.length; i += size) pieces.push(words.slice(i, i + size).join(" "));
    return pieces.filter(Boolean);
}
