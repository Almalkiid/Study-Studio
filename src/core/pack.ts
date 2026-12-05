/** What a card asks you to do. Every kind ends in a tap and a short answer. */
export type CardKind = "explain" | "myth" | "pick" | "scenario" | "spot";

export interface Card {
    id: string;
    kind: CardKind;
    prompt: string;
    choices: string[];
    /** Index of the right choice */
    answer: number;
    /** Shown after the tap: at most two short sentences */
    why: string;
    /** Another way into the topic, for after an unsure or wrong answer */
    angle?: boolean;
}

export interface TopicPack {
    /** Written exactly as the question bank writes it, so the check questions can be found */
    unit: string;
    topic: string;
    cards: Card[];
}

export interface Pack {
    subject: string;
    topics: TopicPack[];
}

const ENOUGH = 4;
const MYTH = ["Myth", "Fact"];

/** Everything wrong with a pack, one line each. Empty when it is fine. */
export function checkPack(value: unknown): string[] {
    const pack = value as Pack;
    if (typeof pack?.subject !== "string" || !Array.isArray(pack.topics) || pack.topics.length === 0) return ["Not a card pack"];
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const topic of pack.topics) {
        const normal = topic.cards.filter((c) => c.angle !== true).length;
        const angle = topic.cards.length - normal;
        if (normal < ENOUGH) problems.push(`${topic.topic}: needs ${ENOUGH} normal cards, has ${normal}`);
        if (angle < ENOUGH) problems.push(`${topic.topic}: needs ${ENOUGH} angle cards, has ${angle}`);
        for (const c of topic.cards) {
            if (seen.has(c.id)) problems.push(`${c.id}: id used twice`);
            seen.add(c.id);
            if (c.choices.length < 2 || c.choices.length > 4) problems.push(`${c.id}: needs 2 to 4 choices`);
            if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer >= c.choices.length) problems.push(`${c.id}: answer is not one of the choices`);
            if (c.kind === "myth" && c.choices.join() !== MYTH.join()) problems.push(`${c.id}: a myth card's choices are Myth, Fact`);
            if (c.prompt.length > 200) problems.push(`${c.id}: prompt is over 200 characters`);
            if (c.why.length > 240) problems.push(`${c.id}: why is over 240 characters`);
        }
    }
    return problems;
}
