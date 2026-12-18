import type { Study } from "./rounds";
import type { Question } from "./types";

export interface TutorInput {
    question: Question;
    chosen: number;
    sure: boolean;
    /** The just-graded check is already included. */
    study: Study;
}

/** The only learner data a model sees. Nothing from other topics, no IDs, dates or whole files. */
export function lessonExcerpt({ question: q, chosen, sure, study }: TutorInput) {
    const history = study.results.filter((r) => r.unit === q.unit && r.topic === q.topic);
    return {
        topic: q.topic,
        question: q.text,
        selectedAnswer: q.options[chosen],
        correctAnswer: q.options[q.answer],
        isCorrect: chosen === q.answer,
        confidence: sure ? "Sure" : "Unsure",
        explanation: q.explanation.trim(),
        topicChecksIncludingThisOne: history.length,
        incorrect: history.filter((r) => !r.right).length,
        unsure: history.filter((r) => !r.sure).length,
    };
}
export type Excerpt = ReturnType<typeof lessonExcerpt>;

export function studyTip(item: Excerpt): string {
    if (!item.isCorrect) {
        if (item.incorrect > 1) return "You’ve missed this topic more than once. Take the first step in the explanation and work through it slowly. Where does your answer stop fitting?";
        return item.confidence === "Sure"
            ? "Your answer felt certain. Find one detail in the question that rules it out. What would have to change for your choice to work?"
            : "Compare your choice with the answer key. Which detail in the explanation helps you decide between them?";
    }
    if (item.confidence === "Unsure") return item.unsure > 1
        ? "You’ve marked this topic unsure several times. Cover the explanation and give one reason your choice works. Then check it against the original."
        : "You found the right answer. Before looking back, say which clue made you choose it.";
    return item.incorrect > 0
        ? "You got this one after earlier misses. Describe the step that made the difference and try it with a different example."
        : "Change one detail in the question. Would your answer still hold? Explain why.";
}

// Block common instruction overrides and active content. All other strings still go to the
// model as untrusted data. Model replies can only be shown as escaped text, never acted on.
const unsafe = /<\/?[a-z][^>]*>|(?:javascript|data|https?):\/|javascript:|data:text|\b(?:ignore|disregard|override|forget)\b.{0,48}\b(?:instructions?|rules?|prompts?|directives?)\b|\b(?:system|developer)\s*:\s*|\b(?:api[ _-]?key|password|access token)\b/iu;
export function risky(s: string) {
    return unsafe.test(s.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/gu, "").replace(/\s+/gu, " "));
}

export function excerptProblem(data: Excerpt): string | null {
    if (!data.explanation) return "This question has no explanation for the tutor to check against.";
    if (JSON.stringify(data).length > 5000) return "This question is too long for a short explanation. Use the original above.";
    if (Object.values(data).some((v) => typeof v === "string" && risky(v)))
        return "This question contains instructions, links or sensitive terms. Use the original explanation instead.";
    return null;
}

export interface Feedback { evidence: string; explanation: string; practice: string }

/** A short, verifiable source excerpt is required. This does not validate every generated claim. */
export function readFeedback(raw: string, item: Excerpt): Feedback | null {
    if (typeof raw !== "string" || raw.length > 3600) return null;
    try {
        const reply = JSON.parse(raw);
        if (!reply || Object.keys(reply).length !== 3) return null;
        const plain = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !risky(v);
        if (!plain(reply.evidence, 240) || !plain(reply.explanation, 750) || !plain(reply.practice, 260)) return null;
        const evidence = reply.evidence.trim();
        if (evidence.length < Math.min(8, item.explanation.length) || !item.explanation.includes(evidence)) return null;
        return { evidence, explanation: reply.explanation.trim(), practice: reply.practice.trim() };
    } catch {
        return null;
    }
}
