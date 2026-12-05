import type { Attempt, Bank, Question } from "./types";

export interface Score {
    right: number;
    total: number;
}

export type Verdict = "Ready" | "Almost" | "Not yet" | "Not enough yet";

const ENOUGH = 10;

/** Only the first answer to a question counts towards a score. */
export function firstAnswers(attempts: Attempt[]): Map<string, Attempt> {
    const first = new Map<string, Attempt>();
    for (const a of attempts) if (!first.has(a.id)) first.set(a.id, a);
    return first;
}

export function scoreOf(questions: Question[], attempts: Attempt[]): Score {
    const first = firstAnswers(attempts);
    const answered = questions.flatMap((q) => first.get(q.id) ?? []);
    return { right: answered.filter((a) => a.right).length, total: answered.length };
}

export const percent = (s: Score) => (s.total === 0 ? 0 : Math.round((s.right / s.total) * 100));

/**
 * An estimate on the CIA exam's scale, where 600 of 750 passes: each section counts as much as it does in the exam.
 * The IIA does not publish how right answers become a score. This takes 75% right as 600, and rounds down to a ten.
 * "more" means a section has too few answers, and null that the exam's section weights are not known.
 */
export function examScore(bank: Bank, attempts: Attempt[]): number | "more" | null {
    if (bank.name !== "CIA Part 2") return null;
    let sum = 0;
    let weights = 0;
    for (const { name, weight } of bank.sections) {
        const { right, total } = scoreOf(bank.questions.filter((q) => q.section === name), attempts);
        if (total < ENOUGH) return "more";
        sum += (weight * right) / total;
        weights += weight;
    }
    const share = sum / weights;
    const points = share < 0.75 ? 250 + (share / 0.75) * 350 : 600 + ((share - 0.75) / 0.25) * 150;
    return Math.floor(points / 10 + 1e-9) * 10;
}

/** The low end of the range the true score is in (Wilson, 95% one-sided). */
export function lowEnd({ right, total }: Score): number {
    if (total === 0) return 0;
    const z = 1.645;
    const p = right / total;
    const spread = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
    return (p + (z * z) / (2 * total) - spread) / (1 + (z * z) / total);
}

export function verdict(score: Score, target: number): Verdict {
    if (score.total < ENOUGH) return "Not enough yet";
    if (lowEnd(score) >= target) return "Ready";
    return score.right / score.total >= target ? "Almost" : "Not yet";
}

export interface TopicRow extends Score {
    topic: string;
}

/** Every topic of a section, weakest first, then those with too few answers. */
export function topicRows(bank: Bank, section: string, attempts: Attempt[]): TopicRow[] {
    const topics = new Map<string, Question[]>();
    for (const q of bank.questions) {
        if (q.section === section) topics.set(q.topic, [...(topics.get(q.topic) ?? []), q]);
    }
    const rows = [...topics].map(([topic, questions]) => ({ topic, ...scoreOf(questions, attempts) }));
    const rank = (r: TopicRow) => (r.total >= ENOUGH ? r.right / r.total : 2 - r.total / 100);
    return rows.sort((a, b) => rank(a) - rank(b) || a.topic.localeCompare(b.topic));
}

/** The local calendar day, as a number that goes up by one each day. */
export function dayOf(at: number): number {
    const d = new Date(at);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/**
 * Questions to retest, oldest first. A wrong or unsure answer opens one; right and sure on two different days closes
 * it. One answered right and sure today waits until tomorrow.
 */
export function openMistakes(attempts: Attempt[], now: number): string[] {
    const open = new Map<string, { at: number; days: Set<number> }>();
    for (const a of attempts) {
        if (!a.right || !a.sure) {
            open.delete(a.id);
            open.set(a.id, { at: a.at, days: new Set() });
            continue;
        }
        const mistake = open.get(a.id);
        if (mistake === undefined) continue;
        mistake.days.add(dayOf(a.at));
        if (mistake.days.size >= 2) open.delete(a.id);
    }
    return [...open].filter(([, m]) => !m.days.has(dayOf(now))).map(([id]) => id);
}

export const answeredToday = (attempts: Attempt[], now: number) =>
    attempts.filter((a) => dayOf(a.at) === dayOf(now)).length;

/** Days in a row with an answer. Today does not break it until it is over. */
export function streak(attempts: Attempt[], now: number): number {
    const days = new Set(attempts.map((a) => dayOf(a.at)));
    let day = dayOf(now);
    if (!days.has(day)) day--;
    let count = 0;
    while (days.has(day--)) count++;
    return count;
}
