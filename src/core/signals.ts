/** Coaching evidence belongs to a course. It is never replayed as a graded check. */
export type SignalInput = { unit: string; topic: string } & (
    | { kind: "link"; prerequisiteUnit: string; prerequisiteTopic: string; active: boolean }
    | { kind: "case"; caseId: string; right: boolean; reason: "concept" | "method" | "reading" | "guess" | "unsure" | "clear" }
    | { kind: "teach"; mode: "self" | "ai"; rating: "retry" | "partial" | "clear" }
    | { kind: "test" | "flash"; attempted: number; correct: number | null; unsure: number; observedAt: number; flagged?: number }
);
export type Signal = SignalInput & { eventId: string; at: number };

const isName = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** Whitelist fields at the boundary. Never copy free-form model responses or recordings. */
export function readSignal(value: unknown): Signal | null {
    if (!value || typeof value !== "object") return null;
    const row = value as Record<string, unknown>;
    const { eventId, at, kind, unit, topic } = row;
    if (typeof eventId !== "string" || !/^[0-9a-f]{32}$/.test(eventId) ||
        typeof at !== "number" || !Number.isFinite(new Date(at).getTime()) ||
        typeof unit !== "string" || typeof topic !== "string") return null;
    const base = { eventId, at, unit, topic };
    switch (kind) {
        case "link": {
            const { prerequisiteUnit, prerequisiteTopic, active } = row;
            if (typeof prerequisiteUnit !== "string" || typeof prerequisiteTopic !== "string" || typeof active !== "boolean" ||
                (prerequisiteTopic === topic && prerequisiteUnit === unit)) return null;
            return { ...base, kind, prerequisiteUnit, prerequisiteTopic, active };
        }
        case "case": {
            const { caseId, right, reason } = row;
            if (!isName(caseId) || typeof right !== "boolean" ||
                !(reason === "concept" || reason === "method" || reason === "reading" ||
                reason === "guess" || reason === "unsure" || reason === "clear")) return null;
            return { ...base, kind, caseId, right, reason };
        }
        case "teach": {
            const { mode, rating } = row;
            if (!(mode === "ai" || mode === "self") || !(rating === "clear" || rating === "retry" || rating === "partial")) return null;
            return { ...base, kind, mode, rating };
        }
        case "test":
        case "flash": {
            const { attempted, correct, unsure, observedAt, flagged } = row;
            if (!count(attempted) || attempted === 0 || !count(unsure) || unsure > attempted ||
                !(correct === null || (count(correct) && correct <= attempted)) ||
                (kind === "flash" ? correct !== null || unsure !== 0 : correct === null || flagged !== undefined) ||
                typeof observedAt !== "number" || !Number.isFinite(new Date(observedAt).getTime()) ||
                (flagged !== undefined && (!count(flagged) || flagged > attempted))) return null;
            return { ...base, kind, attempted, correct, unsure, observedAt, ...(flagged !== undefined && { flagged }) };
        }
        default: return null;
    }
}

/** Stable order even if two devices made a change at the same time.
 * Conflicting versions of one event ID resolve identically on both devices. */
export function mergeSignals(a: Signal[] = [], b: Signal[] = []): Signal[] {
    const unique = new Map<string, Signal>();
    for (const event of [...a, ...b]) {
        const existing = unique.get(event.eventId);
        if (!existing || JSON.stringify(event) > JSON.stringify(existing)) unique.set(event.eventId, event);
    }
    return [...unique.values()].sort((x, y) => x.at - y.at || (x.eventId < y.eventId ? -1 : 1));
}

export function parseSignals(value: unknown): Signal[] | null {
    if (!Array.isArray(value)) return null;
    const signals: Signal[] = [];
    for (const entry of value) {
        const signal = readSignal(entry);
        if (!signal) return null;
        signals.push(signal);
    }
    return mergeSignals(signals);
}

export type Snapshot = Extract<Signal, { kind: "test" | "flash" }>;
const key = (s: SignalInput) => JSON.stringify([s.kind, s.unit, s.topic]);

/** Compare source time before import time so an old backup cannot overwrite newer work. */
export function latestSnapshots(history: Signal[]): Snapshot[] {
    const latest = new Map<string, Snapshot>();
    for (const s of history) {
        if (s.kind !== "test" && s.kind !== "flash") continue;
        const prev = latest.get(key(s));
        const order = prev && (s.observedAt - prev.observedAt || s.attempted - prev.attempted ||
            s.at - prev.at || (s.eventId > prev.eventId ? 1 : -1));
        if (order === undefined || order > 0) latest.set(key(s), s);
    }
    return [...latest.values()];
}

export function snapshotChanged(prev: Snapshot | undefined, input: Extract<SignalInput, { kind: "test" | "flash" }>): boolean {
    if (!prev || input.observedAt > prev.observedAt) return true;
    if (input.observedAt < prev.observedAt || input.attempted < prev.attempted) return false;
    return prev.attempted !== input.attempted || prev.correct !== input.correct || prev.unsure !== input.unsure ||
        (prev.flagged ?? 0) !== (input.flagged ?? 0);
}

/** Importing the same snapshots again should never increase activity. */
export function recordSignals(history: Signal[], inputs: SignalInput[], now: number, id: () => string): Signal[] {
    const latest = new Map(latestSnapshots(history).map((s) => [key(s), s]));
    const added: Signal[] = [];
    for (const input of inputs) {
        if (input.kind === "test" || input.kind === "flash") {
            if (!snapshotChanged(latest.get(key(input)), input)) continue;
        }
        const event = readSignal({ ...input, at: now, eventId: id() });
        if (!event) throw new Error("Invalid coaching event.");
        if (event.kind === "test" || event.kind === "flash") latest.set(key(event), event);
        added.push(event);
    }
    return added.length ? mergeSignals(history, added) : history;
}
