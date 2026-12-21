/** What a card does. "explain" teaches one idea; the others ask a question. Every kind ends in a tap and a short answer. */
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
    /** The source page this card's fact comes from */
    page?: number;
    /** A drawing of the idea, as SVG text, shown under an explanation */
    image?: string;
}

export interface TopicPack {
    /** Written exactly as the question bank writes it, so the check questions can be found */
    unit: string;
    topic: string;
    cards: Card[];
}

export interface Pack {
    subject: string;
    /** The book the pages refer to, such as "HOCK" */
    source?: string;
    topics: TopicPack[];
}

/** A new round opens with 2 explanations then 2 questions; another angle is 1 of each, twice */
const NEEDED = 2;
const MYTH = ["Myth", "Fact"];
const IMAGE_MAX = 20_000;
/**
 * A plain drawing: one <svg> with no script, event handler, embedded page, style sheet, animation or escape,
 * and links only to its own parts. The real guard is that the app shows it as an <img>, where a drawing can
 * neither run script nor load anything; this check keeps packs safe if that ever changes.
 */
const plainDrawing = (s: string): boolean => {
    const t = s.trim();
    return /^<svg[\s>][\s\S]*<\/svg>$/.test(t)
        && (t.match(/<svg[\s>]/gi) ?? []).length === 1 && (t.match(/<\/svg>/gi) ?? []).length === 1
        && !/<(script|foreignObject|style|set|animate\w*)[\s>/]|@import|image-set|\\/i.test(t)
        && !/<[^>]*\son[a-z]+\s*=/i.test(t)
        && [...t.matchAll(/href\s*=\s*["']([^"']*)|url\(\s*["']?([^)"']*)/gi)].every((m) => (m[1] ?? m[2]).startsWith("#"));
};

/** The drawing to show on a card, or nothing. Checked again here because a pack stored on the device before
 *  the pack check knew about drawings never went through it. */
export function cardImage(card: Card): string | undefined {
    const image: unknown = card.image;
    return (card.kind === "explain" || card.id.endsWith("#blank")) && typeof image === "string" && image.length <= IMAGE_MAX && plainDrawing(image) ? image : undefined;
}

/** Everything wrong with a pack, one line each. Empty when it is fine. */
export function checkPack(value: unknown): string[] {
    const pack = value as Pack;
    if (typeof pack?.subject !== "string" || !Array.isArray(pack.topics) || pack.topics.length === 0) return ["Not a card pack"];
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const topic of pack.topics) {
        const groups: [string, Card[]][] = [
            ["explanations", topic.cards.filter((c) => c.angle !== true && c.kind === "explain")],
            ["questions", topic.cards.filter((c) => c.angle !== true && c.kind !== "explain")],
            ["angle explanations", topic.cards.filter((c) => c.angle === true && c.kind === "explain")],
            ["angle questions", topic.cards.filter((c) => c.angle === true && c.kind !== "explain")],
        ];
        for (const [name, cards] of groups) {
            if (cards.length < NEEDED) problems.push(`${topic.topic}: needs ${NEEDED} ${name}, has ${cards.length}`);
        }
        for (const c of topic.cards) {
            if (seen.has(c.id)) problems.push(`${c.id}: id used twice`);
            seen.add(c.id);
            if (c.choices.length < 2 || c.choices.length > 4) problems.push(`${c.id}: needs 2 to 4 choices`);
            if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer >= c.choices.length) problems.push(`${c.id}: answer is not one of the choices`);
            if (c.kind === "myth" && c.choices.join() !== MYTH.join()) problems.push(`${c.id}: a myth card's choices are Myth, Fact`);
            if (c.prompt.length > 200) problems.push(`${c.id}: prompt is over 200 characters`);
            if (c.why.length > 240) problems.push(`${c.id}: why is over 240 characters`);
            if (c.page !== undefined && !(Number.isInteger(c.page) && c.page > 0)) problems.push(`${c.id}: page is not a page number`);
            if (c.image !== undefined) {
                if (typeof c.image !== "string" || !plainDrawing(c.image)) problems.push(`${c.id}: picture is not a plain drawing`);
                else if (c.image.length > IMAGE_MAX) problems.push(`${c.id}: picture is over ${IMAGE_MAX} characters`);
                else if (c.kind !== "explain") problems.push(`${c.id}: a picture goes on an explanation card`);
            }
        }
    }
    return problems;
}

/** Several packs of one subject joined into one: the first subject, the first source found, every topic. */
export function joinPacks(packs: Pack[]): Pack {
    return { subject: packs[0].subject, source: packs.find((p) => p.source)?.source, topics: packs.flatMap((p) => p.topics) };
}

const kinds: CardKind[] = ["explain", "myth", "pick", "scenario", "spot"];
const isCard = (c: unknown): c is Card => {
    const card = c as Card;
    return card !== null && typeof card === "object" && typeof card.id === "string" && kinds.includes(card.kind) && (card.angle === undefined || typeof card.angle === "boolean")
        && typeof card.prompt === "string" && typeof card.why === "string" && typeof card.answer === "number"
        && Array.isArray(card.choices) && card.choices.every((x) => typeof x === "string");
};
const isTopic = (t: unknown): t is TopicPack => {
    const topic = t as TopicPack;
    return typeof topic?.unit === "string" && typeof topic.topic === "string" && Array.isArray(topic.cards) && topic.cards.every(isCard);
};
const isPack = (p: unknown): p is Pack => {
    const pack = p as Pack;
    return typeof pack?.subject === "string" && Array.isArray(pack.topics) && pack.topics.length > 0 && pack.topics.every(isTopic);
};

/** Opens a pack file: one pack or a list of packs of one subject. The first problem, in plain words, if it cannot be used. */
export function readPackFile(text: string): { pack: Pack } | { problem: string } {
    let value: unknown;
    try { value = JSON.parse(text); } catch { return { problem: "That is not a study pack." }; }
    const packs = Array.isArray(value) ? value : [value];
    if (packs.length === 0 || !packs.every(isPack)) return { problem: "That is not a study pack." };
    for (const p of packs as Pack[]) {
        const problems = checkPack(p);
        if (problems.length > 0) return { problem: problems[0] };
    }
    if (new Set((packs as Pack[]).map((p) => p.subject)).size > 1) return { problem: "Every pack in the file must be the same subject." };
    const pack = joinPacks(packs as Pack[]);
    const seen = new Set<string>();
    for (const t of pack.topics) {
        const key = `${t.unit}\n${t.topic}`;
        if (seen.has(key)) return { problem: `${t.topic} is in the file twice.` };
        seen.add(key);
    }
    const ids = new Set<string>();
    for (const c of pack.topics.flatMap((t) => t.cards)) {
        if (ids.has(c.id)) return { problem: `${c.id}: id used twice` };
        ids.add(c.id);
    }
    return { pack };
}
