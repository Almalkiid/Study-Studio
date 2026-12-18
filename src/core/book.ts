import { checkPack, type Card, type Pack } from "./pack";
import type { Bank, Question } from "./types";

/** Text lines retain their original line numbers. Every PDF page is its own source boundary. */
export type BookPage = { page?: number; firstLine?: number; text: string };
type Excerpt = { text: string; line: number; page?: number };
type Gap = { anchor: Excerpt; term: string; quote: string; prompt: string; rank: number };
type Exercise = Pick<Question, "text" | "options" | "answer" | "explanation">;
export interface BookPassage { text: string; location: string; page?: number }
export interface BookLesson {
    id: string;
    name: string;
    location: string;
    cards: Card[];
    checks: Exercise[];
    /** Only held in the draft. Course files contain the chosen cards and checks. */
    passages: BookPassage[];
}
export interface BookDraft {
    source: string;
    lessons: BookLesson[];
    skipped: number;
}

const clean = (text: string) => text.replace(/\s+/gu, " ").trim();
const key = (text: string) => text.normalize("NFKC").toLowerCase();
const location = (a: Excerpt) => a.page === undefined ? "Line " + a.line : "PDF p. " + a.page;
const stop = new Set(("the and are was has had may for but not can any one two all our its you new out how now use per also about after again against among another around because before being " +
    "between both could different does each either enough every first from further have having here into " +
    "just like many might more most much must only other over same should some such than that " +
    "their them then there these they this those through under very were what when where which " +
    "while will with would your using usually often").split(" "));

/** Keep short, literal, whitespace-normalized excerpts. Never insert markup from the file. */
function gaps(a: Excerpt): Gap[] {
    const words = [...a.text.matchAll(/\S+/gu)];
    const candidates: Gap[] = [];
    for (const [i, word] of words.entries()) {
        const match = /^[^\p{L}\p{N}]*([\p{L}][\p{L}\p{M}'’-]{2,30})[^\p{L}\p{N}]*$/u.exec(word[0]);
        if (!match || stop.has(key(match[1]))) continue;
        const term = match[1];
        const start = Math.max(0, Math.min(i - 6, words.length - 13));
        const end = Math.min(start + 13, words.length);
        const offset = words[start].index;
        const before = a.text.slice(offset, word.index + word[0].indexOf(term));
        const after = a.text.slice(offset + before.length + term.length, words[end]?.index ?? a.text.length).trimEnd();
        if (before.length + after.length > 128 || (before + after).includes("____") || key(before + " " + after).split(/[^\p{L}\p{M}]+/u).includes(key(term))) continue;
        const prefix = (start ? "…" : "") + before;
        const suffix = after + (end < words.length ? "…" : "");
        // Prefer likely concepts to adverbs, and subjects of definitions to arbitrary long words.
        const rank = term.length + (/^\s+(?:is|are|means|refers|describes)\b/iu.test(after) ? 15 : 0)
            + (/^(?:\p{Lu})/u.test(term) ? 6 : 0) + (/\b(?:a|an|the|each)\s+$/iu.test(before) ? 5 : 0)
            - (/ly$/iu.test(term) ? 10 : 0);
        candidates.push({ anchor: a, term, quote: prefix + term + suffix, prompt: prefix + "____" + suffix, rank });
    }
    return candidates.sort((a, b) => b.rank - a.rank);
}

/** Rotate across sentences before taking a second term from an excerpt. */
function buildLesson(id: string, heading: string, excerpts: Excerpt[]): BookLesson | null {
    const queues = excerpts.map(gaps).filter((q) => q.length);
    const terms = new Map<string, string>();
    const ordered: Gap[] = [];
    for (let i = 0; queues.some((q) => i < q.length); i++) {
        for (const q of queues) if (q[i]) {
            ordered.push(q[i]);
            terms.set(key(q[i].term), q[i].term);
        }
    }
    if (terms.size < 5 || queues.length < 2) return null;
    const candidates: Gap[] = [];
    const prompts = new Set<string>();
    const seen = new Set<string>();
    // Prefer one target per distinct term. Avoid blanks with more than one source answer.
    const first = new Map<string, string>();
    const ambiguous = new Set<string>();
    for (const g of ordered) {
        const blank = key(g.prompt);
        if (first.has(blank) && first.get(blank) !== key(g.term)) ambiguous.add(blank);
        first.set(blank, key(g.term));
    }
    for (const allowRepeats of [false, true]) {
        for (const g of ordered) {
            const blank = key(g.prompt);
            if (prompts.has(blank) || ambiguous.has(blank) || (!allowRepeats && seen.has(key(g.term)))) continue;
            candidates.push(g);
            prompts.add(blank);
            seen.add(key(g.term));
        }
    }
    if (candidates.length < 6) return null;
    const cite = (g: Gap) => location(g.anchor) + " · “" + g.quote + "”";
    const cost = (s: string, g: Gap) => Math.abs(s.length - g.term.length)
        + (/s$/iu.test(s) === /s$/iu.test(g.term) ? 0 : 6)
        + (/^\p{Lu}/u.test(s) === /^\p{Lu}/u.test(g.term) ? 0 : 4)
        + (key(g.quote).includes(key(s)) ? 20 : 0);
    const exercise = (g: Gap, i: number): Exercise => {
        const answer = (i * 2 + candidates[0].term.length) % 3;
        // Ask in both directions. Reverse choices are short, independently masked excerpts.
        const alternatives = candidates.filter((other) => other.anchor !== g.anchor &&
            !key(other.quote).includes(key(g.term)) && other.prompt.length < 86);
        const reverse = i % 3 === 2 && g.prompt.length < 86 && alternatives.length >= 2;
        const options = reverse ? alternatives.slice(0, 2).map((x) => x.prompt)
            : [...terms.values()].filter((s) => key(s) !== key(g.term))
                .map((term) => ({ term, score: cost(term, g) })).sort((a, b) => a.score - b.score)
                .slice(0, 2).map((x) => x.term);
        options.splice(answer, 0, reverse ? g.prompt : g.term);
        const text = reverse ? "Which blank did “" + g.term + "” fill in the source?"
            : "Complete the excerpt. “" + g.prompt + "”";
        return { text, options, answer, explanation: cite(g) };
    };
    const cards: Card[] = [];
    const starters = [
        "Explain this passage in your own words.",
        "Think of a real example of this idea.",
        "What question does this passage answer?",
        "How would you teach this idea to a friend?",
    ];
    const selected = queues.map((q) => q[0]);
    for (let i = 0; i < 4; i++) {
        const idea = selected[i % selected.length];
        const g = candidates[i];
        const q = exercise(g, i);
        cards.push({
            id: id + "/idea/" + i, kind: "explain", angle: i >= 2, page: idea.anchor.page,
            prompt: "“" + idea.quote + "”", why: location(idea.anchor) + " · " + starters[i],
            choices: ["Got it", "Say more"], answer: 0,
        }, {
            id: id + "/practice/" + i, kind: "pick", angle: i >= 2, page: g.anchor.page,
            prompt: q.text, choices: q.options, answer: q.answer, why: q.explanation,
        });
    }
    // Definition matching is only available when the source provides distinct, unambiguous pairs.
    const definitions: Gap[] = [];
    for (const anchor of excerpts) {
        const match = /^(?:an? |the )?([\p{L}\p{M}’-]+(?: [\p{L}\p{M}’-]+){0,3}) (?:is|are|means|refers to|describes) (.+)$/iu.exec(anchor.text);
        if (!match || match[2].length < 10 || anchor.text.length > 155 || anchor.text.split(" ").length > 15) continue;
        const [, term, prompt] = match;
        if (!stop.has(key(term)) && !key(prompt).includes(key(term))) {
            definitions.push({ anchor, term, prompt, quote: anchor.text, rank: 0 });
        }
    }
    const pairs = definitions.filter((g) => definitions.every((other) => g === other ||
        (key(g.term) !== key(other.term) && key(g.prompt) !== key(other.prompt))));
    const checks: Exercise[] = [];
    if (pairs.length >= 3) {
        for (const [i, g] of pairs.slice(0, 5).entries()) {
            const answer = (i + pairs.length) % 3;
            const options = pairs.filter((h) => h !== g).slice(0, 2).map((h) => h.term);
            options.splice(answer, 0, g.term);
            checks.push({ text: "Which term does this describe? “" + g.prompt + "”", options, answer, explanation: cite(g) });
        }
    }
    for (let i = 4; i < candidates.length && checks.length < 10; i++) checks.push(exercise(candidates[i], i));
    const name = heading || (pairs.length >= 2 ? pairs.map((g) => g.term) : [...terms.values()]).slice(0, 3).join(" · ").slice(0, 72);
    const passages = excerpts.map((a) => ({ text: a.text, page: a.page, location: location(a) }));
    return { id, name, location: location(excerpts[0]), cards, checks, passages };
}

export function draftBook(source: string, fingerprint: string, pages: BookPage[]): BookDraft {
    const draft: BookDraft = { source, lessons: [], skipped: 0 };
    for (const page of pages) {
        let group = 0;
        let excerpts: Excerpt[] = [];
        let heading = "";
        const flush = () => {
            if (excerpts.length === 0) return;
            const id = "book/" + fingerprint + "/" + (page.page ?? "line-" + excerpts[0].line) + "/" + group++;
            const lesson = buildLesson(id, heading, excerpts);
            if (draft.lessons.length >= 1500) throw new Error("Too many lessons for a preview. Choose a shorter range.");
            if (lesson) draft.lessons.push(lesson);
            else draft.skipped++;
            excerpts = [];
        };
        let fence = "";
        const lines = page.text.split(/\r\n?|\n/u);
        for (const [index, line] of lines.entries()) {
            const text = clean(line);
            if (!text) continue;
            const marker = /^(?:```|~~~)/u.exec(text)?.[0];
            if (marker && page.page === undefined) {
                if (!fence || marker === fence) fence = fence ? "" : marker;
                continue;
            }
            if (fence) continue;
            const title = /^#{1,6}\s+(.+)/u.exec(text)?.[1] ?? (/^(?:chapter|unit)\s+\d+/iu.test(text) && text.length < 90 ? text : "");
            if (title) {
                flush();
                heading = title.slice(0, 72);
                continue;
            }
            for (const sentence of text.split(/(?<=[.!?。！？])\s+/u)) {
                if (sentence.length < 15 || /^https?:\/\//iu.test(sentence)) continue;
                // Bound the amount of work per sentence even for malformed files.
                const pieces = sentence.match(/(?:^| )[^ ](?:.{0,498}[^ ])?(?= |$)/gu) ?? [];
                for (const piece of pieces) {
                    if (excerpts.length === 12) flush();
                    excerpts.push({ text: piece.trim(), line: (page.firstLine ?? 1) + index, page: page.page });
                }
            }
        }
        flush();
    }
    if (!draft.lessons.length) {
        throw new Error("No lessons found. Choose a passage with several complete sentences and a variety of terms. Image-only PDFs need text recognition first.");
    }
    return draft;
}

export const MAX_LESSONS = 100;
export function bookCourse(draft: BookDraft, name: string, selected: Set<string>): { bank: Bank; pack: Pack } {
    const title = clean(name);
    if (!title || title.length > 80) throw new Error("Give your course a title of up to 80 characters.");
    const lessons = draft.lessons.filter((lesson) => selected.has(lesson.id));
    if (!lessons.length || lessons.length > MAX_LESSONS) throw new Error("Select between 1 and " + MAX_LESSONS + " lessons.");
    const section = "Reading practice";
    const bank: Bank = { name: title, questions: [], sections: [{ name: section, weight: 1 }] };
    const pack: Pack = { subject: title, topics: [], source: draft.source };
    const used = new Set<string>();
    for (const [i, lesson] of lessons.entries()) {
        const unit = "Study Unit " + (1 + Math.floor(i / 4)) + ": " + lessons[i - i % 4].location;
        let topic = lesson.name;
        let n = 1;
        while (used.has(topic)) topic = lesson.name + " (" + ++n + ")";
        used.add(topic);
        pack.topics.push({ unit, topic, cards: lesson.cards });
        for (const [j, q] of lesson.checks.entries()) {
            bank.questions.push({ ...q, section, topic, unit, id: lesson.id + "/check/" + j });
        }
    }
    if (checkPack(pack).length) throw new Error("These passages could not be converted to valid lesson cards.");
    return { bank, pack };
}
