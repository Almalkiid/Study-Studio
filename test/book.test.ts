import { describe, expect, it } from "vitest";
import { previewBook } from "../src/books";
import { bookCourse, draftBook, MAX_LESSONS } from "../src/core/book";
import { buildMap, statusOf } from "../src/core/map";
import { readPackFile } from "../src/core/pack";
import { emptyStudy, stageRound } from "../src/core/rounds";
import { isBank } from "../src/core/session";

const passage = [
    "Sunlight contains many different colours.",
    "A prism separates white light into a spectrum.",
    "Violet bends more sharply than red.",
    "Each wavelength travels differently through glass.",
];
const text = passage.join(" ");
const read = (file: File, from = 1, to = 100, signal = new AbortController().signal) =>
    previewBook(file, from, to, signal, () => undefined);

describe("reading books locally", () => {
    it("keeps source line numbers through range selection, blank lines and Markdown headers", async () => {
        const file = new File(["Other text\r\n# Light\r\n\r\n" + passage.join("\r\n")], "My notes.md");
        const { draft, end } = await read(file, 2, 100);
        expect(end).toBe(7);
        expect(draft.source).toBe("My notes.md");
        expect(draft.lessons).toHaveLength(1);
        const lesson = draft.lessons[0];
        expect(lesson.name).toBe("Light");
        expect(lesson.location).toBe("Line 4");
        for (const q of lesson.checks) {
            const [, n, quote] = /^Line (\d+) · “(.+)”$/.exec(q.explanation)!;
            expect(passage[Number(n) - 4]).toContain(quote.replaceAll("…", ""));
        }
    });
    it("uses the file contents as the identifier and skips fenced code", async () => {
        const contents = text + "\n~~~\n# Hidden\n" + text + "\n~~~";
        const id = async (body: string, file: string) => (await read(new File([body], file))).draft.lessons;
        const [a, b, c] = await Promise.all([id(contents, "a.txt"), id(contents, "b.md"), id(text, "a.txt")]);
        expect(a).toHaveLength(1);
        expect(a).toEqual(b);
        expect(a[0].id).not.toBe(c[0].id);
    });
    it("rejects missing text, unsupported types, binary files and unsafe ranges before generation", async () => {
        const file = new File([text], "a.txt");
        await expect(read(file, 0)).rejects.toThrow(/range/);
        await expect(read(file, 2)).rejects.toThrow(/earlier/);
        await expect(read(file, 1, 2001)).rejects.toThrow(/range/);
        await expect(read(new File([text], "a.epub"))).rejects.toThrow(/Choose a PDF/);
        await expect(read(new File([Uint8Array.of(0xff)], "a.md"))).rejects.toThrow(/UTF-8/);
        await expect(read(new File(["hello"], "a.md"))).rejects.toThrow(/No lessons/);
        await expect(read(new File(["x".repeat(600001)], "a.md"))).rejects.toThrow(/shorter range/);
        await expect(read(file, 1, 5, AbortSignal.abort())).rejects.toThrow();
        expect(() => draftBook("scan.pdf", "id", [{ text: "", page: 5 }])).toThrow(/text recognition/);
    });
});

describe("building courses", () => {
    const draft = draftBook("notes.pdf", "fingerprint", [{ page: 2, text }, { page: 7, text }]);
    const all = new Set(draft.lessons.map((l) => l.id));
    const { bank, pack } = bookCourse(draft, " Reading  lab ", all);
    it("produces valid independent lessons, preserving physical PDF page numbers and unique IDs", () => {
        expect(isBank(bank)).toBe(true);
        expect(readPackFile(JSON.stringify(pack))).toEqual({ pack });
        expect(bank.name).toBe("Reading lab");
        expect(pack.topics[0].topic).not.toBe(pack.topics[1].topic);
        expect(new Set(bank.questions.map((q) => q.id)).size).toBe(bank.questions.length);
        for (const [i, t] of pack.topics.entries()) {
            const page = i ? 7 : 2;
            expect(t.cards).toHaveLength(8);
            expect(t.cards.every((c) => c.page === page && c.why.startsWith("PDF p. " + page))).toBe(true);
            const checks = bank.questions.filter((q) => q.topic === t.topic);
            expect(checks.length).toBeGreaterThanOrEqual(5);
            for (const q of checks) {
                expect(q.explanation).toContain("PDF p. " + page);
                expect(new Set(q.options).size).toBe(3);
                expect(t.cards.map((c) => c.prompt)).not.toContain(q.text);
                const quote = q.explanation.split("“")[1].slice(0, -1);
                expect(text).toContain(quote.replaceAll("…", ""));
                if (q.text.startsWith("Complete")) {
                    expect(q.text).toContain(quote.replace(q.options[q.answer], "____"));
                } else {
                    expect(q.options[q.answer].replace("____", q.text.split("“")[1].split("”")[0])).toBe(quote);
                }
            }
        }
        const path = buildMap(bank, pack, false);
        expect(statusOf(path, emptyStudy(), 0).get(path[0].id)?.current).toBe(true);
        expect(stageRound(path[0].topic!, bank, emptyStudy(), 0).question?.topic).toBe(pack.topics[0].topic);
    });
    it("makes questions from distinct definitions with answers found in their original passages", () => {
        const definitions = [
            "A prism is a transparent object with flat surfaces.",
            "Reflection means the return of light from a surface.",
            "Refraction describes a change in direction across media.",
        ];
        const generated = draftBook("science.md", "science", [{ text: definitions.join("\n") }]);
        const matches = generated.lessons[0].checks.filter((q) => q.text.startsWith("Which term"));
        expect(matches).toHaveLength(3);
        expect(matches.map((q) => q.options[q.answer])).toEqual(["prism", "Reflection", "Refraction"]);
        matches.forEach((q, i) => expect(q.explanation).toContain(definitions[i]));
    });
    it("uses only approved lessons and refuses empty or excessive selections", () => {
        const single = bookCourse(draft, "Light", new Set([draft.lessons[1].id]));
        expect(single.pack.topics).toHaveLength(1);
        expect(single.pack.topics[0].cards[0].page).toBe(7);
        expect(() => bookCourse(draft, "  ", all)).toThrow(/title/);
        expect(() => bookCourse(draft, "A", new Set())).toThrow(/Select/);
        expect(() => bookCourse({ ...draft, lessons: Array(MAX_LESSONS + 1).fill(draft.lessons[0]) }, "B", all)).toThrow(/Select/);
        expect(bookCourse(draft, "Renamed", all).bank.questions).toEqual(bank.questions);
    });
    it("does not use ambiguous blanks or put arbitrary content into executable card fields", () => {
        const source = "Silver reflects light. Copper reflects light. " + text + " <img onerror='alert(1)'>.";
        const drafted = draftBook("input.md", "f", [{ text: source }]);
        expect(drafted.lessons[0].cards.every((card) => card.image === undefined)).toBe(true);
        expect(JSON.stringify(drafted.lessons)).not.toContain("____ reflects light.");
    });
});
