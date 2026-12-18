import { describe, expect, it } from "vitest";
import { courseFile, courseId, readCourse } from "../src/course-store";
import { isBook } from "../src/subjects/course";
import { courses } from "../src/subjects";

describe("portable private courses", () => {
    const { bank, pack } = courses.statistics;
    it("round trips valid content without progress and scopes by the lessons", async () => {
        const text = courseFile(bank, pack);
        const copy = readCourse(text)!;
        expect(copy).toEqual({ bank, pack });
        expect(JSON.parse(text).study).toBeUndefined();
        const id = await courseId(copy);
        expect(isBook(id)).toBe(true);
        expect(await courseId({ bank: { ...bank, name: "New name" }, pack })).toBe(id);
        expect(await courseId(courses.physics)).not.toBe(id);
        expect(await courseId({ bank, pack: { ...pack, topics: pack.topics.slice(1) } })).not.toBe(id);
    });
    it("rejects missing lessons, unlinked questions, duplicate IDs, bad schema and malformed files", () => {
        expect(readCourse(courseFile(bank, courses.physics.pack))).toBeNull();
        expect(readCourse(courseFile({ ...bank, sections: [] }, pack))).toBeNull();
        expect(readCourse(courseFile({ ...bank, questions: [...bank.questions, bank.questions[0]] }, pack))).toBeNull();
        expect(readCourse(courseFile(bank, { ...pack, topics: pack.topics.slice(1) }))).toBeNull();
        expect(readCourse(courseFile(bank, pack).replace('"schemaVersion":1', '"schemaVersion":2'))).toBeNull();
        expect(readCourse("null")).toBeNull();
    });
});
