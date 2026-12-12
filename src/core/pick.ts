import { firstAnswers, openMistakes } from "./score";
import type { Attempt, Bank, Question, SetChoice } from "./types";

type Random = () => number;
const PER_TOPIC = 2;

export function shuffle<T>(items: T[], random: Random): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/**
 * How many questions each group gives, by weight. Groups that have run out are filled from the others. Parts of a
 * question are drawn by chance, so a small share still gets its turn over several small sets.
 */
export function quotas(weights: number[], available: number[], size: number, random: Random = Math.random): number[] {
    const out = weights.map(() => 0);
    let left = Math.min(size, available.reduce((a, b) => a + b, 0));
    while (left > 0) {
        const room = available.map((n, i) => n - out[i]);
        const total = weights.reduce((sum, w, i) => sum + (room[i] > 0 ? w : 0), 0);
        const share = weights.map((w, i) => (room[i] > 0 ? (w / total) * left : 0));
        const give = share.map((n, i) => Math.min(Math.floor(n), room[i]));
        const rest = share.map((n, i) => (give[i] < room[i] ? n % 1 : 0));
        let extra = Math.round(share.reduce((sum, n) => sum + (n % 1), 0));
        while (extra-- > 0 && rest.some((n) => n > 0)) {
            let at = random() * rest.reduce((a, b) => a + b, 0);
            const i = rest.findIndex((n) => n > 0 && (at -= n) < 0);
            const drawn = i === -1 ? rest.findIndex((n) => n > 0) : i;
            give[drawn]++;
            rest[drawn] = 0;
        }
        give.forEach((n, i) => (out[i] += n));
        left -= give.reduce((a, b) => a + b, 0);
    }
    return out;
}

export const topicKey = (q: Question) => `${q.section}\n${q.topic}`;

/** The questions never answered, in the chosen topics. */
export function unseenIn(bank: Bank, attempts: Attempt[], topics: string[]): Question[] {
    const first = firstAnswers(attempts);
    const chosen = new Set(topics);
    return bank.questions.filter((q) => !first.has(q.id) && (chosen.size === 0 || chosen.has(topicKey(q))));
}

/** The next set: only questions never answered. Untried topics come first, then the weakest, unless it is random. */
export function pickNext(bank: Bank, attempts: Attempt[], choice: SetChoice, random: Random = Math.random): string[] {
    const { setSize, mix, topics } = choice;
    const unseen = unseenIn(bank, attempts, topics);
    if (mix === "random") return shuffle(unseen, random).slice(0, setSize).map((q) => q.id);

    const chosen = new Set(topics);
    const whole = (questions: Question[]) => topics.length === 0 || questions.every((q) => chosen.has(topicKey(q)));
    // Equal shares go to what was ticked: a whole section counts once, and so does a whole unit, or a topic on its own
    const groups = bank.sections.flatMap((s) => {
        const pool = unseen.filter((q) => q.section === s.name);
        const inSection = bank.questions.filter((q) => q.section === s.name);
        if (mix === "exam" || whole(inSection)) return [{ weight: mix === "equal" ? 1 : s.weight, pool }];
        const wholeUnits = new Set(inSection.map((q) => q.unit).filter((unit) => whole(inSection.filter((q) => q.unit === unit))));
        const part = (q: Question) => (wholeUnits.has(q.unit) ? q.unit : topicKey(q));
        return [...new Set(pool.map(part))].map((key) => ({ weight: 1, pool: pool.filter((q) => part(q) === key) }));
    });
    const counts = quotas(groups.map((g) => g.weight), groups.map((g) => g.pool.length), setSize, random);
    const first = firstAnswers(attempts);

    const tally = new Map<string, { right: number; total: number }>();
    for (const q of bank.questions) {
        const answer = first.get(q.id);
        if (answer === undefined) continue;
        const key = topicKey(q);
        const row = tally.get(key) ?? { right: 0, total: 0 };
        row.total++;
        if (answer.right) row.right++;
        tally.set(key, row);
    }
    const strength = (key: string) => {
        const row = tally.get(key);
        // Untried topics come before every tried one; the +1/+2 keeps one lucky answer from looking like mastery
        return row === undefined ? -1 : (row.right + 1) / (row.total + 2);
    };
    const picked = groups.flatMap(({ pool }, i) => fromTopics(pool, counts[i], strength, random));
    return shuffle(picked, random).map((q) => q.id);
}

function fromTopics(pool: Question[], count: number, strength: (key: string) => number, random: Random): Question[] {
    const topics = new Map<string, Question[]>();
    for (const q of shuffle(pool, random)) topics.set(topicKey(q), [...(topics.get(topicKey(q)) ?? []), q]);
    const order = [...topics.keys()].sort((a, b) => strength(a) - strength(b));
    const out: Question[] = [];
    // One from each topic in turn. Past two each, only when the section has too few topics left to fill the set
    for (let round = 0; out.length < count; round++) {
        for (const key of order) {
            const q = topics.get(key)![round];
            if (q !== undefined && out.length < count) out.push(q);
        }
        if (round >= PER_TOPIC - 1 && order.every((key) => topics.get(key)!.length <= round + 1)) break;
    }
    return out;
}

/** The mistakes waiting the longest. */
export function pickRetest(bank: Bank, attempts: Attempt[], size: number, now: number): string[] {
    const known = new Set(bank.questions.map((q) => q.id));
    return openMistakes(attempts, now).filter((id) => known.has(id)).slice(0, size);
}
