import { cardImage, type Card, type TopicPack } from "./pack";

/** Generated cards end with this suffix. They never appear in a pack file. */
export const BLANK_SUFFIX = "#blank";
export const BLANK_PROMPT = "Which word fills the gap in the picture?";
const GAP = "_____";

// A caption keyword is a bold tspan, the way the drawings highlight the idea to remember.
const KEYWORD = /(<tspan\b[^>]*\bfont-weight="(?:800|900|bold)"[^>]*>)([^<]{2,24})(<\/tspan>)/g;

const plain = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"").replace(/&#39;/g, "'").trim();
const fold = (s: string) => s.toLocaleLowerCase("en");

/** FNV-1a over UTF-16 code units: the same value on every device and in Swift. */
export function stableHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** Highlighted caption words in reading order. Symbols and repeats are skipped. */
export function keywords(svg: string): string[] {
    const out: string[] = [];
    for (const m of svg.matchAll(KEYWORD)) {
        const word = plain(m[2]);
        if (/\p{L}/u.test(word) && !out.some((w) => fold(w) === fold(word))) out.push(word);
    }
    return out;
}

/** The drawing with one keyword replaced by a gap. Its colour and weight stay, so the gap stands out. */
export function blankDrawing(svg: string, word: string): string {
    let done = false;
    return svg.replace(KEYWORD, (all, open: string, text: string, close: string) => {
        if (done || fold(plain(text)) !== fold(word)) return all;
        done = true;
        return open + GAP + close;
    });
}

/**
 * A picture question built from an explanation card's drawing: one highlighted word is hidden,
 * the other choices come from the topic's other drawings. Undefined when there are too few words.
 */
export function blankCard(topic: TopicPack, source: Card): Card | undefined {
    const image = cardImage(source);
    if (!image) return;
    const own = keywords(image);
    if (own.length === 0) return;
    const word = own[stableHash(source.id) % own.length];
    const taken = new Set(own.map(fold));
    const pool: string[] = [];
    for (const card of topic.cards) {
        const other = card === source ? undefined : cardImage(card);
        if (!other) continue;
        for (const w of keywords(other)) {
            if (!taken.has(fold(w))) {
                taken.add(fold(w));
                pool.push(w);
            }
        }
    }
    if (pool.length < 2) return;
    const [a, b] = pool.map((w) => ({ w, h: stableHash(source.id + "\n" + w) }))
        .sort((x, y) => x.h - y.h || (x.w < y.w ? -1 : x.w > y.w ? 1 : 0)).map((x) => x.w);
    const answer = stableHash(source.id + BLANK_SUFFIX) % 3;
    const choices = [a, b];
    choices.splice(answer, 0, word);
    return {
        id: source.id + BLANK_SUFFIX, kind: "pick", prompt: BLANK_PROMPT, choices, answer,
        why: `The missing word is “${word}”. ${source.prompt}`, angle: source.angle, image: blankDrawing(image, word),
    };
}

export const isBlank = (card: Card) => card.id.endsWith(BLANK_SUFFIX);

/** Picture questions for drawings the learner has already seen in this topic. */
export function seenBlanks(topic: TopicPack, shown: readonly string[]): Card[] {
    const seen = new Set(shown);
    return topic.cards.filter((c) => c.kind === "explain" && seen.has(c.id))
        .map((c) => blankCard(topic, c)).filter((c): c is Card => c !== undefined);
}
