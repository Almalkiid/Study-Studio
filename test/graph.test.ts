import { describe, expect, it } from "vitest";
import { buildGraph, linkProblem, weakFoundation } from "../src/core/graph";
import type { TopicPack } from "../src/core/pack";
import { emptyStudy } from "../src/core/rounds";
import type { Signal } from "../src/core/signals";
import { courses } from "../src/subjects";

const { bank, pack } = courses.physics;
const [distance, speed, acceleration, force, mass] = pack.topics;
const now = 200_000_000;
const link = (target: TopicPack, source: TopicPack, id: number, active = true, at = now): Signal => ({
    kind: "link", topic: target.topic, unit: target.unit, prerequisiteUnit: source.unit, prerequisiteTopic: source.topic,
    eventId: id.toString(16).padStart(32, "0"), at, active,
});
const result = (target: TopicPack, right: boolean) => ({
    questionId: bank.questions.find((q) => q.topic === target.topic)!.id,
    at: now, topic: target.topic, unit: target.unit, right, sure: true,
});

describe("prerequisite graph", () => {
    it("connects playable lessons in both directions without inferring links from imported names or IDs", () => {
        const { nodes } = buildGraph("physics", pack, bank, emptyStudy(), now);
        expect(nodes[4].parents.map((p) => p.lesson)).toEqual([force, acceleration]);
        expect(nodes[2].children[0]).toBe(nodes[4]);
        const other = buildGraph("personal", pack, bank, emptyStudy(), now);
        expect(other.nodes.every((n) => n.parents.length === 0 && n.children.length === 0)).toBe(true);
        const without = { ...bank, questions: bank.questions.filter((q) => q.topic !== force.topic) };
        const reduced = buildGraph("physics", pack, without, emptyStudy(), now);
        expect(reduced.nodes).toHaveLength(5);
        expect(reduced.foundation(mass)?.lesson).toBe(acceleration);
    });

    it("prioritizes the weakest transitive foundation but does not repeat a confident pass early", () => {
        const study = { ...emptyStudy(), results: [result(distance, false), result(force, true)] };
        expect(weakFoundation("physics", pack, bank, study, mass, now)).toBe(distance);
        expect(weakFoundation("physics", pack, bank, { ...emptyStudy(), results: [result(distance, true)] }, speed, now)).toBeUndefined();
        expect(weakFoundation("physics", pack, bank, study, distance, now)).toBeUndefined();
    });

    it("shares existing map evidence and computes missing entries from the same study", () => {
        const study = { ...emptyStudy(), results: [result(distance, true), result(speed, false)] };
        const snapshot = buildGraph("physics", pack, bank, study, now);
        const first = snapshot.nodes[0].progress;
        const graph = buildGraph("physics", pack, bank, study, now, new Map([[distance, first]]));
        expect(graph.nodes[0].progress).toBe(first);
        expect(graph.nodes[1].progress).toEqual(snapshot.nodes[1].progress);
    });

    it("rejects direct, duplicate and transitive cycles through the built-in course", () => {
        const { nodes } = buildGraph("physics", pack, bank, emptyStudy(), now);
        expect(linkProblem(nodes[0], nodes[0])).toMatch(/own/);
        expect(linkProblem(nodes[1], nodes[0])).toMatch(/already linked/);
        expect(linkProblem(nodes[0], nodes[4])).toMatch(/cycle/);
        expect(linkProblem(nodes[0], nodes[3])).toBeUndefined();
    });

    it("keeps repeated topic names in separate units distinct and ignores unavailable endpoints", () => {
        const twin = { ...distance, unit: force.unit };
        const custom = { ...pack, topics: [distance, twin] };
        const checks = { ...bank, questions: [bank.questions[0], { ...bank.questions[0], id: "twin", unit: twin.unit }] };
        const signals = [link(distance, twin, 1), link(distance, speed, 2), link(twin, twin, 3)];
        const { nodes } = buildGraph("book-abc", custom, checks, { ...emptyStudy(), signals }, now);
        expect(nodes[0].parents.map((n) => n.lesson)).toEqual([twin]);
        expect(nodes[0].custom.has(nodes[1])).toBe(true);
        expect(nodes[1].parents).toHaveLength(0);
    });

    it("converges after simultaneous conflicting edits and honors explicit removal", () => {
        const a = link(speed, distance, 1);
        const b = link(distance, speed, 2);
        for (const signals of [[a, b], [b, a]]) {
            const { nodes } = buildGraph("personal", pack, bank, { ...emptyStudy(), signals }, now);
            expect(nodes[1].parents[0]).toBe(nodes[0]);
            expect(nodes[0].parents).toHaveLength(0);
            expect(nodes[0].conflicts[0]).toBe(nodes[1]);
        }
        const removed = link(distance, speed, 3, false, now + 1);
        const after = buildGraph("personal", pack, bank, { ...emptyStudy(), signals: [removed, b, a] }, now + 1);
        expect(after.nodes[0].conflicts).toHaveLength(0);
        expect(after.foundation(speed)?.lesson).toBe(distance);
        expect(after.foundation(distance)).toBeUndefined();
    });
});
