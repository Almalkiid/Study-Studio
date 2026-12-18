import { withFullNames } from "./hock";
import type { Pack, TopicPack } from "./pack";
import type { Study } from "./rounds";
import { firstAnswers } from "./score";
import { emptyProgress, readBackup } from "./session";
import type { Backup, Bank, Question } from "./types";

type Topic = Pick<TopicPack, "unit" | "topic">;
const key = (t: Topic) => JSON.stringify([t.unit, t.topic]);

/** Only unambiguous matches with both lesson cards and checks can start a practice round. */
export function bridgeTopics(pack: Pack, bank: Bank, study: Study) {
    const known = new Set(bank.questions.map(key));
    const latest = new Map<string, { at: number; needsWork: boolean }>();
    for (const r of study.results) {
        if (r.unit) latest.set(key({ unit: r.unit, topic: r.topic }), { at: r.at, needsWork: !r.right || !r.sure });
    }
    for (const exam of study.exams ?? []) {
        for (const a of exam.answers) {
            if (a.right || !a.unit) continue;
            const id = key({ unit: a.unit, topic: a.topic });
            if (exam.at > (latest.get(id)?.at ?? -Infinity)) latest.set(id, { at: exam.at, needsWork: true });
        }
    }
    return pack.topics.filter((t) => known.has(key(t))).map((lesson) => ({
        lesson, id: key(lesson), needsWork: latest.get(key(lesson))?.needsWork ?? false,
    }));
}

/** Keep the default Flashcard Studio :: separator unambiguous. Render user text as text,
 * including Markdown links, schedule comments, Obsidian embeds and cloze delimiters. */
const literal = (s: string) => s.replace(/\s+/gu, " ").trim()
    .replace(/[&<>:#*={}`~_\\[\]|$^]/g, (c) => `&#${c.charCodeAt(0)};`);

export interface RecallCard {
    front: string;
    back: string;
}

export function recallCards(lessons: TopicPack[]): RecallCard[] {
    const seen = new Set<string>();
    const cards: RecallCard[] = [];
    for (const lesson of lessons) {
        for (const card of lesson.cards) {
            // Use practice cards only. Never reveal a bank's independent checks in a recall deck.
            if (card.kind === "explain") continue;
            const choices = card.choices.map((option, i) => "ABCD"[i] + ". " + option).join(" · ");
            const front = [lesson.topic, card.prompt, choices].join(" — ").replace(/\s+/gu, " ").trim();
            const back = [card.choices[card.answer], card.why].join(" — ").replace(/\s+/gu, " ").trim();
            const identity = JSON.stringify([front, back]);
            if (seen.has(identity)) continue;
            seen.add(identity);
            cards.push({ front, back });
        }
    }
    return cards;
}

export function flashcardNote(cards: RecallCard[]) {
    // A fixed prefix also prevents headings, lists or fences from an untrusted topic name.
    return "#flashcards\n\n" + cards.map(({ front, back }) => `Recall · ${literal(front)}::${literal(back)}`).join("\n\n") + "\n";
}

/** Test Prep Studio's "Open a question file" accepts v1 backups. Scope the bank to the
 * selected lessons, project only the documented fields and leave the assessment history blank. */
export function practiceFile(bank: Bank, lessons: Topic[]): Backup | null {
    const selected = new Set(lessons.map(key));
    const questions = bank.questions.filter((q) => selected.has(key(q)))
        .map(({ id, section, unit, topic, text, options, answer, explanation }) =>
            ({ id, section, unit, topic, text, options, answer, explanation }));
    if (!questions.length || new Set(questions.map((q) => q.id)).size !== questions.length) return null;
    const used = new Set(questions.map((q) => q.section));
    const sections = bank.sections.filter((s) => used.has(s.name)).map(({ name, weight }) =>
        ({ name, weight: weight > 0 && Number.isFinite(weight) ? weight : 1 }));
    if (sections.length !== used.size || new Set(sections.map((s) => s.name)).size !== used.size) return null;
    return {
        app: "test-prep-studio", version: 1,
        bank: { name: "Study Studio — " + bank.name, sections, questions },
        progress: emptyProgress(),
    };
}

export interface PrepScore extends Topic {
    attempted: number;
    correct: number;
    unsure: number;
    observedAt: number;
}

/** Return only aggregate observations. Never write these to the learner's FSRS or mastery record. */
export function prepReport(text: string, bank: Bank, lessons: Topic[]) {
    const backup = readBackup(text);
    if (!backup || backup.progress.version !== 1) throw new Error("Choose a Test Prep Studio v1 backup with results.");
    const unique = (items: Question[]) => {
        const byId = new Map<string, Question | null>();
        for (const q of items) byId.set(q.id, byId.has(q.id) ? null : q);
        return byId;
    };
    const incoming = unique(withFullNames(backup.bank).questions);
    const local = unique(withFullNames(bank).questions);
    const selected = new Set(lessons.map(key));
    const scores = new Map<string, PrepScore>();
    let skipped = 0;
    // Test Prep's denominator uses the first recorded answer for each ID, including on a retest.
    const first = firstAnswers(backup.progress.attempts);
    for (const [id, a] of first) {
        const q = incoming.get(id);
        const here = local.get(id);
        if (!q || !here || !selected.has(key(here)) || key(q) !== key(here) || q.section !== here.section
            || q.text !== here.text || q.answer !== here.answer || JSON.stringify(q.options) !== JSON.stringify(here.options)
            || !Number.isInteger(a.chosen) || a.chosen < 0 || a.chosen >= q.options.length
            || a.right !== (q.answer === a.chosen) || typeof a.sure !== "boolean" || !Number.isFinite(new Date(a.at).getTime())) {
            skipped++;
            continue;
        }
        const item = scores.get(key(here)) ?? { unit: here.unit, topic: here.topic, attempted: 0, correct: 0, unsure: 0, observedAt: a.at };
        item.attempted++;
        item.correct += Number(a.right);
        item.unsure += Number(!a.sure);
        item.observedAt = Math.max(item.observedAt, a.at);
        scores.set(key(here), item);
    }
    if (!first.size) throw new Error("No completed questions yet. Save a backup after answering a set in Test Prep Studio.");
    if (!scores.size) throw new Error("No first answers match this course. Check the subject and question file.");
    const rows = [...scores.values()].sort((a, b) =>
        a.correct / a.attempted - b.correct / b.attempted || b.unsure - a.unsure || b.attempted - a.attempted);
    return { rows, skipped, name: backup.bank.name };
}
