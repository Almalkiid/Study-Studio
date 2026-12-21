import { isSkipTest } from "./learning";
import { withFullNames } from "./hock";
import type { Pack, TopicPack } from "./pack";
import type { Study } from "./rounds";
import { firstAnswers } from "./score";
import { emptyProgress, readBackup } from "./session";
import { latestSnapshots, type SignalInput } from "./signals";
import type { Backup, Bank, Question } from "./types";

type Topic = Pick<TopicPack, "unit" | "topic">;
const key = (t: Topic) => JSON.stringify([t.unit, t.topic]);

export type StudioRow = Extract<SignalInput, { kind: "test" | "flash" }>;

export function studioNeedsWork(row: StudioRow) {
    return row.kind === "flash" ? !!row.flagged : row.unsure > 0 || (row.correct !== null && row.correct < row.attempted);
}

export function studioSummary(row: StudioRow) {
    if (row.kind === "test") return `${row.correct}/${row.attempted} correct on first try · ${row.unsure} unsure`;
    return `${row.attempted} reviewed card${row.attempted === 1 ? "" : "s"} · ${row.flagged ?? 0} relearning or marked as leeches`;
}

/** Only unambiguous matches with both lesson cards and checks can start a practice round. */
export function bridgeTopics(pack: Pack, bank: Bank, study: Study) {
    const known = new Set(bank.questions.map(key));
    const latest = new Map<string, { at: number; needsWork: boolean }>();
    for (const r of study.results) {
        if (r.unit === undefined) continue;
        const id = key({ unit: r.unit, topic: r.topic });
        const previous = latest.get(id);
        const needsWork = !r.right || !r.sure;
        if (!previous || r.at > previous.at || (r.at === previous.at && needsWork)) latest.set(id, { at: r.at, needsWork });
    }
    for (const exam of study.exams ?? []) {
        if (isSkipTest(exam.id)) continue;
        for (const a of exam.answers) {
            if (a.right || a.unit === undefined) continue;
            const id = key({ unit: a.unit, topic: a.topic });
            if (exam.at >= (latest.get(id)?.at ?? -Infinity)) latest.set(id, { at: exam.at, needsWork: true });
        }
    }
    // Keep independent sources separate. A new, confident local check resolves older suggestions.
    for (const row of latestSnapshots(study.signals ?? [])) {
        const id = key(row);
        if (studioNeedsWork(row) && row.observedAt >= (latest.get(id)?.at ?? -Infinity))
            latest.set(id, { at: row.observedAt, needsWork: true });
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

const recallLine = ({ front, back }: RecallCard) => `Recall · ${literal(front)}::${literal(back)}`;

export function flashcardNote(cards: RecallCard[]) {
    // A fixed prefix also prevents headings, lists or fences from an untrusted topic name.
    return "#flashcards\n\n" + cards.map(recallLine).join("\n\n") + "\n";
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
export function prepReport(text: string, bank: Bank, lessons: Topic[], now = Date.now()) {
    const backup = readBackup(text);
    if (!backup || backup.progress.version !== 1 || typeof backup.bank.name !== "string")
        throw new Error("Choose a Test Prep Studio v1 backup with results.");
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
            || a.right !== (q.answer === a.chosen) || typeof a.sure !== "boolean"
            || !Number.isSafeInteger(a.at) || a.at < 0 || a.at > now) {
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

/** Read the ten fixed fields written by Flashcard Studio's FsrsState.formatScheduleAsComment.
 * This is deliberately narrower than the companion's reader. Require one reviewed, active,
 * time-stamped basic card. The f7= extension and memory parameters are never replayed. */
function reviewedCard(comment: string, now: number) {
    const segment = /^<!--SR:!fsrs,([^!<>]+)-->(?:\s+\^[a-zA-Z0-9-]+)?$/.exec(comment);
    if (!segment) return null;
    const [due, interval, stability, difficulty, state, reps, lapses, steps, last, ...meta] =
        segment[1].split(",").map((s) => s.trim());
    const count = (s: string) => /^\d+$/.test(s) && Number.isSafeInteger(Number(s));
    const timestamp = (s: string) => {
        const ms = Date.parse(s);
        return Number.isFinite(ms) && new Date(ms).toISOString() === s ? ms : -1;
    };
    const observedAt = timestamp(last);
    if (observedAt < 0 || observedAt > now || timestamp(due) < observedAt ||
        !count(interval) || !count(steps) || !count(reps) || !count(lapses) || Number(reps) < 1 || Number(lapses) > Number(reps) ||
        !Number.isFinite(Number(stability)) || Number(stability) <= 0 || !(Number(difficulty) >= 1 && Number(difficulty) <= 10) ||
        !["1", "2", "3"].includes(state) || meta.includes("susp")) return null;
    return { observedAt, flagged: state === "3" || meta.includes("leech") };
}

export type StudioReport = { name: string; rows: StudioRow[]; skipped: number };

/** Match the full escaped prompt, options AND answer. Titles or vault IDs alone cannot
 * reliably identify a Study Studio lesson. Exclude ambiguous and duplicated cards. */
export function flashReport(text: string, lessons: TopicPack[], now = Date.now()): StudioReport {
    const owners = new Map<string, Topic | null>();
    for (const lesson of lessons) {
        for (const card of recallCards([lesson])) {
            const line = recallLine(card);
            owners.set(line, owners.has(line) ? null : lesson);
        }
    }

    const reviews = new Map<string, ReturnType<typeof reviewedCard>>();
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
    if (!lines.some((line) => line.trim() === "#flashcards"))
        throw new Error("Choose a #flashcards Markdown note exported from this course.");
    let fence = "";
    let total = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trimEnd();
        if (fence) {
            if (line.startsWith(fence)) fence = "";
            continue;
        }
        fence = /^(`{3,}|~{3,})/.exec(line)?.[0] ?? "";
        if (!line.startsWith("Recall · ")) continue;
        total++;
        // The companion accepts the comment at the end of the card or on the next line.
        const index = line.indexOf("<!--SR:");
        const body = (index < 0 ? line : line.slice(0, index)).trimEnd();
        const comment = index < 0 ? lines[i + 1]?.trimEnd() ?? "" : line.slice(index);
        if (owners.get(body)) reviews.set(body, reviews.has(body) ? null : reviewedCard(comment, now));
    }

    let skipped = total;
    const scores = new Map<string, StudioRow>();
    for (const [body, review] of reviews) {
        if (!review) continue;
        skipped--;
        const { unit, topic } = owners.get(body)!;
        const id = key({ unit, topic });
        const row: StudioRow = scores.get(id) ?? {
            kind: "flash", unit, topic, attempted: 0, correct: null, unsure: 0, flagged: 0, observedAt: 0,
        };
        row.attempted++;
        row.flagged = (row.flagged ?? 0) + Number(review.flagged);
        row.observedAt = Math.max(row.observedAt, review.observedAt);
        scores.set(id, row);
    }
    if (!scores.size) throw new Error("No reviewed cards matched. Use an unchanged export from this course after FSRS reviews. Include the schedule comments.");
    const rows = [...scores.values()].sort((a, b) => (b.flagged ?? 0) - (a.flagged ?? 0) || b.observedAt - a.observedAt);
    return { name: "Flashcard Studio", rows, skipped };
}
