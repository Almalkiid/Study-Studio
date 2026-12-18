import { describe, expect, it } from "vitest";
import { foundationFor } from "../src/core/foundations";
import { buildMap, statusOf } from "../src/core/map";
import { emptyStudy } from "../src/core/rounds";
import { courses } from "../src/subjects";

describe("voluntary practice and prerequisite suggestions", () => {
    const { bank, pack } = courses.statistics;
    const map = buildMap(bank, pack, false);
    const [base, next] = map;
    const now = 200_000_000;
    const attempt = (at: number, n = next, right = false, variant = 0) => ({
        questionId: n.checkIds![variant], topic: n.topicName!, unit: n.unit!, right, sure: true, at,
    });

    it("keeps a missed out-of-order topic in the recommendation queue without unlocking the entire path", () => {
        const status = statusOf(map, { ...emptyStudy(), results: [attempt(now)] }, now);
        expect(status.get(next.id)).toMatchObject({ unlocked: true, current: true, needsReview: true });
        expect(status.get(map[2].id)?.unlocked).toBe(false);
    });
    it("suggests a related foundation until demonstrated, and never infers one for imported content", () => {
        const status = statusOf(map, emptyStudy(), now);
        expect(foundationFor("statistics", next, map, status)).toBe(base);
        expect(foundationFor("personal", next, map, status)).toBeUndefined();
        const results = [attempt(now - 90_000_000, base, true), attempt(now, base, true, 1)];
        const later = statusOf(map, { ...emptyStudy(), results }, now);
        expect(foundationFor("statistics", next, map, later)).toBeUndefined();
    });
});
