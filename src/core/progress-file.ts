import { mergeSignals, parseSignals } from "./signals";
import type { Study } from "./rounds";

const FORMAT = "study-studio-progress";
const PERSONAL = "personal";

/** The progress backup: the study record only, never the question bank or the card packs. */
export const progressFile = (study: Study, now: number, subject = PERSONAL): string =>
    JSON.stringify({ format: FORMAT, schemaVersion: 1, subject, exportedAt: new Date(now).toISOString(), study }, null, 1);

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isShown = (x: unknown) => Array.isArray(x) && x.every((id) => typeof id === "string");
const isTime = (x: unknown) => typeof x === "number" && Number.isFinite(new Date(x).getTime());
/** Optional on old devices. An event ID distinguishes identical answers at the same instant. */
export function newEventId(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
const isEvent = (x: unknown): x is Record<string, unknown> => isObject(x)
    && (x.eventId === undefined || (typeof x.eventId === "string" && /^[0-9a-f]{32}$/.test(x.eventId)));
const isResult = (x: unknown) => isEvent(x) && typeof x.topic === "string" && typeof x.questionId === "string"
    && (x.unit === undefined || typeof x.unit === "string") && (x.shown === undefined || isShown(x.shown))
    && isTime(x.at) && typeof x.right === "boolean" && typeof x.sure === "boolean";
const isAnswer = (x: unknown) => isObject(x) && typeof x.id === "string" && typeof x.topic === "string"
    && (x.unit === undefined || typeof x.unit === "string") && typeof x.right === "boolean";
const isExam = (x: unknown) => isEvent(x) && typeof x.id === "string" && isTime(x.at)
    && Array.isArray(x.answers) && x.answers.every(isAnswer);

/** Original backups predate subject separation and belong to personal study. */
export function readProgressFile(text: string, subject = PERSONAL): Study | null {
    let file: { format?: unknown; schemaVersion?: unknown; subject?: unknown; study?: Partial<Study> | null };
    try {
        file = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof file !== "object" || file === null || file.format !== FORMAT || file.schemaVersion !== 1) return null;
    if ((file.subject === undefined ? PERSONAL : file.subject) !== subject) return null;
    return validateStudy(file.study);
}

/** The same checks protect the browser store and both transfer paths. */
export function validateStudy(study: Partial<Study> | null | undefined): Study | null {
    if (typeof study !== "object" || study === null || !Array.isArray(study.results) || !Array.isArray(study.shown)) return null;
    const exams = study.exams === undefined ? [] : study.exams;
    if (!study.results.every(isResult) || !isShown(study.shown)) return null;
    if (!Array.isArray(exams) || !exams.every(isExam)) return null;
    // Rounds with card metadata must account for the tail of the flat history.
    const tail = study.results.flatMap((r) => r.shown ?? []);
    const shown = study.shown;
    const offset = shown.length - tail.length;
    if (offset < 0 || tail.some((id, i) => id !== shown[offset + i])) return null;
    const signals = study.signals === undefined ? [] : parseSignals(study.signals);
    if (!signals) return null;
    return { results: study.results, shown, exams, ...(signals.length && { signals }) };
}

/** Preserve independent answers even when two devices recorded them in the same millisecond. */
function union<T extends { at: number }>(a: T[], b: T[], key: (event: T) => string): T[] {
    const events = new Map<string, T>();
    for (const history of [a, b]) {
        // Keep repeated occurrences within a history, while matching the same occurrences on restore.
        const counts = new Map<string, number>();
        for (const event of history) {
            const id = key(event);
            const n = counts.get(id) ?? 0;
            counts.set(id, n + 1);
            events.set(n + ":" + id, event);
        }
    }
    return [...events].sort(([ka, x], [kb, y]) => x.at - y.at || (ka < kb ? -1 : ka > kb ? 1 : 0)).map(([, event]) => event);
}

/** Older exports only have an ordered list of card IDs, without links to individual rounds. */
function legacyCards(study: Study): string[] {
    const linked = study.results.reduce((n, r) => n + (r.shown?.length ?? 0), 0);
    return study.shown.slice(0, study.shown.length - linked);
}

/** Preserve both legacy sequences, including replays. Exact timing across old devices is unknowable.
 * Use the longer history as the base so importing any subsequence again is a no-op. */
function mergeLegacy(a: string[], b: string[]): string[] {
    if (a.length === 0 || b.length === 0) return a.concat(b);
    if (a.length < b.length || (a.length === b.length && JSON.stringify(a) > JSON.stringify(b))) return mergeLegacy(b, a);
    const last = new Map(a.map((id, i) => [id, i]));
    const out: string[] = [];
    let j = 0;
    for (let i = 0; i < a.length; i++) {
        // Insert unmatched cards before the next shared card, matching each appearance only once.
        while (j < b.length && (last.get(b[j]) ?? -1) < i) out.push(b[j++]);
        if (a[i] === b[j]) j++;
        out.push(a[i]);
    }
    return out.concat(b.slice(j));
}

/** Merge each new round once, then replay its card IDs in chronological order. */
export function mergeStudy(a: Study, b: Study): Study {
    const results = union(a.results, b.results, (r) => JSON.stringify([r.eventId, r.at, r.unit, r.topic, r.questionId, r.right, r.sure, r.shown]));
    const signals = mergeSignals(a.signals, b.signals);
    const legacy = mergeLegacy(legacyCards(a), legacyCards(b));
    return {
        results,
        ...(signals.length && { signals }),
        shown: legacy.concat(results.flatMap((r) => r.shown ?? [])),
        exams: union(a.exams ?? [], b.exams ?? [], (e) =>
            JSON.stringify([e.eventId, e.at, e.id, e.answers.map((answer) => [answer.id, answer.unit, answer.topic, answer.right])])),
    };
}
