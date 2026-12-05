import type { Study } from "./rounds";

const FORMAT = "study-studio-progress";

/** The progress backup: the study record only, never the question bank or the card packs. */
export const progressFile = (study: Study, now: number): string =>
    JSON.stringify({ format: FORMAT, schemaVersion: 1, exportedAt: new Date(now).toISOString(), study }, null, 1);

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isResult = (x: unknown) => isObject(x) && typeof x.topic === "string" && typeof x.questionId === "string"
    && typeof x.at === "number" && typeof x.right === "boolean" && typeof x.sure === "boolean";
const isAnswer = (x: unknown) => isObject(x) && typeof x.id === "string" && typeof x.topic === "string" && typeof x.right === "boolean";
const isExam = (x: unknown) => isObject(x) && typeof x.id === "string" && typeof x.at === "number"
    && Array.isArray(x.answers) && x.answers.every(isAnswer);

/** Reads a progress backup. null when the text is not one. */
export function readProgressFile(text: string): Study | null {
    let file: { format?: unknown; schemaVersion?: unknown; study?: Partial<Study> | null };
    try {
        file = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof file !== "object" || file === null || file.format !== FORMAT || file.schemaVersion !== 1) return null;
    const study = file.study;
    if (typeof study !== "object" || study === null || !Array.isArray(study.results) || !Array.isArray(study.shown)) return null;
    const exams = study.exams === undefined ? [] : study.exams;
    if (!study.results.every(isResult) || !study.shown.every((id) => typeof id === "string")) return null;
    if (!Array.isArray(exams) || !exams.every(isExam)) return null;
    return { results: study.results, shown: study.shown, exams };
}

/** Adds what `b` has and `a` lacks; nothing in `a` is dropped, and merging the same file again changes nothing. */
export function mergeStudy(a: Study, b: Study): Study {
    const union = <T,>(x: T[], y: T[], key: (t: T) => string, at: (t: T) => number): T[] => {
        const seen = new Set(x.map(key));
        return [...x, ...y.filter((t) => !seen.has(key(t)) && seen.add(key(t)))].sort((p, q) => at(p) - at(q));
    };
    const shown = new Set(a.shown);
    return {
        results: union(a.results, b.results, (r) => `${r.topic}\n${r.questionId}\n${r.at}`, (r) => r.at),
        shown: [...a.shown, ...b.shown.filter((id) => !shown.has(id) && shown.add(id))],
        exams: union(a.exams ?? [], b.exams ?? [], (e) => `${e.id}\n${e.at}`, (e) => e.at),
    };
}
