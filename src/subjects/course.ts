import type { Card, Pack } from "../core/pack";
import type { Bank, Question } from "../core/types";

export type BuiltIn = "statistics" | "physics";
export type BookId = `book-${string}`;
export type Subject = BuiltIn | "personal" | BookId;
export const isBook = (id: string): id is BookId => /^book-[0-9a-f]{64}$/.test(id);
export const isBuiltIn = (id: Subject): id is BuiltIn => id === "statistics" || id === "physics";

type Idea = [prompt: string, why: string];
type Exercise = [prompt: string, correct: string, firstAlternative: string, secondAlternative: string, why: string];

export interface Course {
    id: BuiltIn;
    title: string;
    section: string;
    units: {
        title: string;
        topics: {
            title: string;
            ideas: Idea[];
            alternatives: Idea[];
            practice: Exercise[];
            checks: Exercise[];
        }[];
    }[];
}

/** Build original courses in the same formats as imported lessons. IDs stay stable across reloads. */
export function buildCourse(course: Course): { bank: Bank; pack: Pack } {
    const questions: Question[] = [];
    const pack: Pack = { subject: course.title, topics: [] };
    for (const [u, unitData] of course.units.entries()) {
        const unit = `Study Unit ${u + 1}: ${unitData.title}`;
        for (const [t, data] of unitData.topics.entries()) {
            const topic = data.title;
            const prefix = `${course.id}/${u + 1}/${t + 1}`;
            const cards: Card[] = [...data.ideas, ...data.alternatives].map(([prompt, why], i) => ({
                id: `${prefix}/idea/${i}`, kind: "explain", prompt, why, choices: ["Got it", "Say more"], answer: 0, angle: i >= data.ideas.length,
            }));
            for (const [i, [prompt, correct, a, b, why]] of data.practice.entries()) {
                const answer = (i + u + t) % 3;
                const choices = [a, b];
                choices.splice(answer, 0, correct);
                cards.push({ id: `${prefix}/card/${i}`, kind: i % 2 ? "scenario" : "pick", prompt, choices, answer, why, angle: i >= 2 });
            }
            pack.topics.push({ unit, topic, cards });
            for (const [i, [text, correct, a, b, explanation]] of data.checks.entries()) {
                const answer = (2 * i + t + u) % 3;
                const options = [a, b];
                options.splice(answer, 0, correct);
                questions.push({ id: `${prefix}/check/${i}`, section: course.section, unit, topic, text, options, answer, explanation });
            }
        }
    }
    return { pack, bank: { name: course.title, sections: [{ name: course.section, weight: 1 }], questions } };
}
