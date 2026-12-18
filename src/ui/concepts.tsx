import { useState } from "preact/hooks";
import { foundationFor } from "../core/foundations";
import type { MapNode, NodeStatus } from "../core/map";
import type { ConceptProgress } from "../core/learning";
import { isBook, type Subject } from "../subjects/course";
import "./concepts.css";

interface Props {
    subject: Subject;
    nodes: MapNode[];
    status: Map<string, NodeStatus>;
    onPlay: (n: MapNode) => void;
}
const stamp = (t: number, now: number) => t <= now ? "Due now"
    : new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function NextReview({ progress: p, now }: { progress: ConceptProgress; now: number }) {
    return (
        <div class="review-times">
            {p.independentAt !== null && <div><span>Different question</span><b>{stamp(p.independentAt, now)}</b></div>}
            {p.dueAt !== null && <div><span>Next FSRS review</span><b>{stamp(p.dueAt, now)}</b></div>}
            {p.reviewId !== null && p.recall !== null && <span class="muted">Estimated recall for the due question · {Math.round(100 * p.recall)}%</span>}
        </div>
    );
}

export function Foundation({ subject, current, nodes, status, onPlay }: Props & { current: MapNode }) {
    const p = status.get(current.id)?.progress;
    const base = p && p.misses >= 2 && foundationFor(subject, current, nodes, status);
    if (!base) return null;
    return <button class="base-link" onClick={() => onPlay(base)}>Revisit a foundation · {base.topicName}</button>;
}

const categories = ["Demonstrated", "Learning", "Needs review", "New"] as const;
type Scope = "All" | ConceptProgress["mastery"];
export function ConceptPanel({ subject, nodes, status, onPlay, now }: Props & { now: number }) {
    const [filter, choose] = useState<Scope>("All");
    const [query, search] = useState("");
    const [open, expand] = useState(false);
    const entries = nodes.flatMap((node) => {
        const p = status.get(node.id)?.progress;
        return node.playable && p ? [{ node, p }] : [];
    });
    if (!entries.length) return null;
    const counts = categories.map((label) => entries.filter(({ p }) => p.mastery === label).length);
    const visible = entries.filter(({ node, p }) => (filter === "All" || p.mastery === filter)
        && (node.unit + " " + node.topicName).toLowerCase().includes(query.trim().toLowerCase()));
    const reviews = entries.flatMap(({ p }) => [p.dueAt, p.independentAt]).filter((n): n is number => n !== null);
    return (
        <details class="card concept-panel" onToggle={(e) => expand(e.currentTarget.open)}>
            <summary>
                <span class="row"><b>Concept mastery</b><span class="muted">{counts[0]} of {entries.length} demonstrated</span></span>
                <span class="concept-ribbon" aria-hidden="true">
                    {counts.map((count, i) => count > 0 && <i key={i} class={`level-${i}`} style={{ flex: count }} />)}
                </span>
                <span class="row muted">
                    <span>{reviews.length ? "Scheduled · " + stamp(Math.min(...reviews), now) : "See your evidence and review dates"}</span>
                    <span class="inspect">{open ? "Hide" : "Explore"}</span>
                </span>
            </summary>
            {open && <div class="evidence">
                <p class="muted">A concept is one topic. Answer two different checks correctly and confidently at least 24 hours apart. An unsure answer or a miss restarts that evidence. A due review brings it back for practice.</p>
                <p class="muted">FSRS schedules individual questions using your answers and a 90% recall target. Stars track stage passes separately.</p>
                {isBook(subject) && <p class="note">Book checks measure recall of selected passages. They cannot establish that you can apply an idea in a new situation.</p>}
                <div class="filters">
                    {(["All", ...categories] as const).map((category, i) =>
                        <button key={category} aria-pressed={filter === category} onClick={() => choose(category)}>
                            {category} · {i ? counts[i - 1] : entries.length}
                        </button>)}
                </div>
                <input type="search" class="text" aria-label="Find a concept" placeholder="Search by topic or unit"
                    value={query} onInput={(e) => search(e.currentTarget.value)} />
                {visible.length === 0 && <p class="muted">No concepts match this filter.</p>}
                {visible.map(({ node, p }) => {
                    const base = foundationFor(subject, node, nodes, status);
                    return (
                        <details key={node.id} class="concept-row">
                            <summary>
                                <span class="muted">{node.unit?.replace(/^Study Unit (\d+): /, "Unit $1 · ")}</span>
                                <b>{node.topicName}</b>
                                <span class="concept-state"><i class={`level-${categories.indexOf(p.mastery)}`} />{p.mastery}</span>
                            </summary>
                            <div class="evidence">
                                {p.attempts > 0 && <div class="check-counts">
                                    <span><b>{p.correct}/{p.attempts}</b>Correct</span>
                                    <span><b>{p.unsure}</b>Unsure</span>
                                    <span><b>{p.distinct}</b>Distinct passes</span>
                                </div>}
                                <p>{p.reason}</p>
                                <NextReview progress={p} now={now} />
                                {base && <button class="base-link" onClick={() => onPlay(base)}>Build on · {base.topicName}</button>}
                                <button class="plain" onClick={() => onPlay(node)}>Practise this concept</button>
                            </div>
                        </details>
                    );
                })}
            </div>}
        </details>
    );
}
