import type { Bank, Question, Section } from "./types";

/** CIA Part 2: the last study unit of each section, and the section's share of the exam. */
const CIA_PART_2 = [
    { name: "Engagement Planning", weight: 50, lastUnit: 7 },
    { name: "Information Gathering, Analysis, and Evaluation", weight: 40, lastUnit: 15 },
    { name: "Engagement Supervision and Communication", weight: 10, lastUnit: 17 },
];

/** The first version shortened two names, and banks saved then still have them. */
const SHORT_NAMES: Record<string, string> = {
    "Information Gathering": CIA_PART_2[1].name,
    Supervision: CIA_PART_2[2].name,
};
export const fullName = (section: string) => SHORT_NAMES[section] ?? section;

export function withFullNames(bank: Bank): Bank {
    if (bank.name !== "CIA Part 2") return bank;
    return {
        ...bank,
        sections: bank.sections.map((s) => ({ ...s, name: fullName(s.name) })),
        questions: bank.questions.map((q) => ({ ...q, section: fullName(q.section) })),
    };
}

export interface Parsed {
    name: string;
    questions: Question[];
    /** Questions found but not safe to use: no four options, or the two answer marks disagree */
    skipped: string[];
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Reads the text of a HOCK "Q & answer" PDF. Each question is printed twice; only the second has its options. */
export function parseHock(raw: string): Parsed {
    const name = /^.*?\b(CIA Part \d)\b.*HOCK/m.exec(raw)?.[1] ?? "Question bank";
    const text = raw
        .replace(/\r/g, "")
        .replace(/^\d+\/\d+\/\d+, .*HOCK International.*$/gm, "")
        .replace(/^https?:\/\/\S*hockinternational\S*.*$/gm, "");
    const found = new Map<string, Question>();
    const seen = new Set<string>();

    for (const block of text.split(/^(?=\d+\. Question ID:)/m).slice(1)) {
        const head = /^\d+\. Question ID:\s*([A-Z]+\d*\s+[\d.]+)\s*\(Topic:\s*([^]*?)\)\s*\n/.exec(block);
        if (head === null) continue;
        const id = oneLine(head[1]);
        seen.add(id);
        const question = readQuestion(id, oneLine(head[2]), name, block.slice(head[0].length));
        if (question !== null) found.set(id, question);
    }
    return { name, questions: [...found.values()], skipped: [...seen].filter((id) => !found.has(id)) };
}

function readQuestion(id: string, topic: string, bank: string, body: string): Question | null {
    const explained = /^Correct Answer Explanation for ([A-Z]):/m.exec(body);
    const unit = /^Study Unit (\d+):\s*([^]*?)\s+covers\s+the\s+information/m.exec(body);
    if (explained === null || unit === null) return null;

    const asked = body.slice(0, unit.index);
    const marks = [...asked.matchAll(/^([A-Z])\. /gm)];
    // The options are the last run of A, B, C, D, so a lettered list inside the question is not taken for them
    const start = marks.map((m) => m[1]).lastIndexOf("A");
    if (start === -1) return null;
    const options = marks.slice(start).map((mark, i, all) =>
        oneLine(asked.slice(mark.index + mark[0].length, all[i + 1]?.index)),
    );
    const letters = marks.slice(start).map((m) => m[1]).join("");
    if (letters.length < 2 || !"ABCDEFGH".startsWith(letters)) return null;

    const answer = letters.indexOf(explained[1]);
    const marked = options.findIndex((option) => option.endsWith("correct") && !option.endsWith(" correct"));
    if (answer === -1 || marked !== answer) return null;
    options[answer] = options[answer].slice(0, -"correct".length).trim();

    const explanation = body.slice(explained.index + explained[0].length).replace(/^Question \d+ of \d+[^]*$/m, "");
    return {
        id,
        topic,
        unit: `Study Unit ${unit[1]}: ${oneLine(unit[2])}`,
        section: sectionOf(bank, Number(unit[1])) ?? oneLine(unit[2]),
        text: oneLine(asked.slice(0, marks[start].index)),
        options,
        answer,
        explanation: oneLine(explanation),
    };
}

function sectionOf(bank: string, unit: number): string | null {
    if (bank !== "CIA Part 2") return null;
    return CIA_PART_2.find((section) => unit <= section.lastUnit)?.name ?? null;
}

/** Whether a file is worth adding. HOCK's "Q only" PDFs do carry the answers to one or two of their questions. */
export function checkFile(file: string, { questions, skipped }: Parsed): { ok: boolean; problem: string | null } {
    const no = (problem: string) => ({ ok: false, problem: `${file}: ${problem}` });
    if (questions.length + skipped.length === 0) return no("no questions found");
    if (skipped.length >= questions.length) return no("the answers are not in this file. Choose the version that shows them");
    if (skipped.length === 0) return { ok: true, problem: null };
    return { ok: true, problem: `${file}: ${skipped.length} questions left out because their answer was unclear` };
}

/** Adds newly read questions to a bank. A question already there is replaced, so a PDF can be loaded twice. */
export function addToBank(bank: Bank | null, parsed: Parsed[]): Bank {
    const questions = new Map((bank?.questions ?? []).map((q) => [q.id, q]));
    for (const file of parsed) for (const q of file.questions) questions.set(q.id, q);
    const all = [...questions.values()];
    const sections: Section[] = [...new Set(all.map((q) => q.section))].map((name) => ({
        name,
        weight: CIA_PART_2.find((s) => s.name === name)?.weight ?? all.filter((q) => q.section === name).length,
    }));
    const order = (name: string) => CIA_PART_2.findIndex((s) => s.name === name);
    sections.sort((a, b) => order(a.name) - order(b.name));
    return { name: bank?.name ?? parsed[0]?.name ?? "Question bank", sections, questions: all };
}
