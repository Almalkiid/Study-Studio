import { createStore, del, entries, set } from "idb-keyval";
import { readPackFile, type Pack } from "./core/pack";
import { isBank } from "./core/session";
import type { Bank } from "./core/types";
import { isBook, type BookId } from "./subjects/course";

export interface SavedCourse { bank: Bank; pack: Pack }
const books = createStore("study-studio-books", "courses");
const FORMAT = "study-studio-course";

/** Keep course content local and portable, independent of progress and the original upload. */
export function courseFile(bank: Bank, pack: Pack) {
    return JSON.stringify({ format: FORMAT, schemaVersion: 1, bank, pack });
}

export function readCourse(text: string): SavedCourse | null {
    try {
        const file = JSON.parse(text);
        if (file?.format !== FORMAT || file.schemaVersion !== 1 || !isBank(file.bank)) return null;
        const bank: Bank = file.bank;
        const parsed = readPackFile(JSON.stringify(file.pack));
        if ("problem" in parsed) return null;
        const { pack } = parsed;
        if (!pack.subject.trim() || pack.subject !== bank.name || (pack.source !== undefined && typeof pack.source !== "string")) return null;
        const sections = new Set(bank.sections.map((s) => s.name));
        const key = (x: { unit: string; topic: string }) => JSON.stringify([x.unit, x.topic]);
        const topics = new Set(pack.topics.map(key));
        const matched = new Set(bank.questions.map(key));
        if (matched.size !== topics.size || sections.size !== bank.sections.length
            || new Set(bank.questions.map((q) => q.id)).size !== bank.questions.length
            || bank.questions.some((q) => !topics.has(key(q)) || !sections.has(q.section))) return null;
        return { bank, pack };
    } catch {
        return null;
    }
}

/** Reimporting the same lessons under another display name reconnects to existing progress. */
export async function courseId({ bank, pack }: SavedCourse): Promise<BookId> {
    const body = JSON.stringify([bank.questions, pack.topics]);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
    return `book-${Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export async function listCourses(): Promise<[BookId, SavedCourse][]> {
    const all = await entries<string, SavedCourse>(books);
    const saved: [BookId, SavedCourse][] = [];
    for (const [id, data] of all) {
        if (!isBook(id)) continue;
        const course = readCourse(courseFile(data?.bank, data?.pack));
        if (course && await courseId(course) === id) saved.push([id, course]);
    }
    return saved;
}
export const saveCourse = (id: BookId, course: SavedCourse) => set(id, course, books);
export const archiveCourse = (id: BookId) => del(id, books);
