import { fullName } from "./hock";
import type { Answer, Attempt, Backup, Bank, CurrentSet, Progress } from "./types";

export const emptyProgress = (): Progress => ({
    version: 1, attempts: [], current: null, last: null, settings: { setSize: 10, mix: "exam", topics: [], dailyGoal: 50, target: 0.8 },
});

/** Progress saved by an older version gets the settings it did not have, and the full section names. */
export function upgrade(p: Progress): Progress {
    const settings = { ...emptyProgress().settings, ...p.settings };
    const topics = settings.topics.map((key) => {
        const [section, topic] = key.split("\n");
        return `${fullName(section)}\n${topic}`;
    });
    return { ...p, settings: { ...settings, topics } };
}

export const newSet = (kind: CurrentSet["kind"], ids: string[]): CurrentSet => ({
    kind, ids, index: 0, answers: ids.map(() => ({ chosen: null, sure: true })),
});

export const answered = (set: CurrentSet | null) => (set === null ? 0 : set.ids.length - unanswered(set));
export const unanswered = (set: CurrentSet) => set.answers.filter((a) => a.chosen === null).length;

export function setAnswer(set: CurrentSet, index: number, change: Partial<Answer>): CurrentSet {
    return { ...set, answers: set.answers.map((a, i) => (i === index ? { ...a, ...change } : a)) };
}

/** Finishes the set on screen. Nothing happens when it was already finished in another tab, or has blanks. */
export function finishSet(progress: Progress, shown: CurrentSet, bank: Bank, now: number): Progress {
    const set = progress.current;
    if (set === null || set.ids.join() !== shown.ids.join() || unanswered(set) > 0) return progress;
    const byId = new Map(bank.questions.map((q) => [q.id, q]));
    const attempts = set.ids.map((id, i): Attempt => {
        const { chosen, sure } = set.answers[i];
        return { id, at: now, chosen: chosen!, sure, right: byId.get(id)?.answer === chosen };
    });
    return { ...progress, attempts: [...progress.attempts, ...attempts], current: null, last: set };
}

/** Validate every field used by the subject library, lesson and assessment screens.
 * Older banks can omit a section weight. Such sections stay out of weighted mocks. */
export function isBank(value: unknown): value is Bank {
    const bank = value as Bank;
    const text = (s: unknown) => typeof s === "string" && s.trim().length > 0;
    return text(bank?.name) && Array.isArray(bank.sections)
        && bank.sections.every((s) => text(s?.name) && (s.weight === undefined || Number.isFinite(s.weight)))
        && Array.isArray(bank.questions) && bank.questions.every((q) =>
            text(q?.id) && text(q.text) && text(q.topic) && text(q.unit) && text(q.section)
            && typeof q.explanation === "string" && Array.isArray(q.options)
            && q.options.length >= 2 && q.options.length <= 8 && q.options.every(text)
            && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
}

/** Reads a backup file, or returns null when it is not one. */
export function readBackup(text: string): Backup | null {
    try {
        const b = JSON.parse(text) as Backup;
        const ok =
            b.app === "test-prep-studio" && b.version === 1 &&
            isBank(b.bank) && b.bank.sections.length > 0 && b.bank.questions.length > 0 &&
            b.progress.attempts.every((a) => typeof a.id === "string" && typeof a.at === "number" && typeof a.right === "boolean") &&
            typeof b.progress.settings.setSize === "number";
        return ok ? b : null;
    } catch {
        return null;
    }
}
