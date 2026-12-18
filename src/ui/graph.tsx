import { useMemo, useRef, useState } from "preact/hooks";
import { buildGraph, linkProblem, type GraphNode } from "../core/graph";
import type { Pack, TopicPack } from "../core/pack";
import type { Study } from "../core/rounds";
import type { SignalInput } from "../core/signals";
import type { Bank } from "../core/types";
import type { Subject } from "../subjects/course";
import { NextReview } from "./concepts";
import "./graph.css";

interface Props {
    subject: Subject;
    bank: Bank;
    pack: Pack;
    initialLesson?: TopicPack;
    study: Study;
    onPlay: (unit: string, topic: string) => void;
    onRecord: (signal: SignalInput) => void;
}

const title = ({ lesson }: GraphNode) => [lesson.topic, lesson.unit].filter(Boolean).join(" · ");

function Status({ node }: { node: GraphNode }) {
    const label = node.progress.mastery;
    return <span class="graph-state" data-state={label}>{label}</span>;
}

function Branch({ group, above, choose }: { group: GraphNode[]; above: boolean; choose: (n: GraphNode) => void }) {
    if (!group.length) return null;
    // A narrow screen fits two neighbors per row. For wider branches the
    // connectors meet a common rail, with the relationship spelled out above.
    const ends = group.length === 2 ? [25, 75] : [50];
    const wires = <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
        {ends.map((x) => {
            const start = above ? x : 50;
            const end = above ? 50 : x;
            return <path key={x} vector-effect="non-scaling-stroke"
                d={`M${start} 0 C${start} 17 ${end} 10 ${end} 25`} />;
        })}
        {(above ? [50] : ends).map((x) => <path key={"arrow" + x} class="graph-arrow" d={`M${x - 1.5} 22 h3 l-1.5 8 Z`} />)}
    </svg>;
    return <div class="graph-branch" role="group" aria-label={above ? "Prerequisites" : "Builds toward"}>
        {!above && wires}
        <div class="graph-neighbors" data-count={group.length}>
            {group.map((node, i) =>
                <button key={i} onClick={() => choose(node)} aria-label={title(node) + " · " + node.progress.mastery}>
                    <b>{node.lesson.topic}</b>
                    {group.some((n) => n !== node && n.lesson.topic === node.lesson.topic)
                        && <span class="muted">{node.lesson.unit}</span>}
                    <Status node={node} />
                </button>)}
        </div>
        {above && wires}
    </div>;
}

function initial(nodes: GraphNode[]) {
    return nodes.find((n) => n.progress.mastery === "Needs review")
        ?? nodes.find((n) => n.parents.length && n.children.length)
        ?? nodes.find((n) => n.parents.length) ?? nodes[0];
}

export function KnowledgeGraph({ subject, bank, pack, study, onPlay, onRecord, initialLesson }: Props) {
    const { graph, now } = useMemo(() => {
        const now = Date.now();
        return { graph: buildGraph(subject, pack, bank, study, now), now };
    }, [subject, pack, bank, study]);
    const { nodes } = graph;
    const [focus, setFocus] = useState(() => nodes.indexOf(nodes.find((n) => n.lesson === initialLesson) ?? initial(nodes)));
    const [query, search] = useState("");
    const [pending, select] = useState(-1);
    const [message, announce] = useState("");
    const heading = useRef<HTMLHeadingElement>(null);
    if (!nodes.length) return <p class="note">Add a pack with matching questions to explore topic links.</p>;
    const current = nodes[focus] ?? nodes[0];
    const { lesson, progress } = current;
    const base = graph.foundation(lesson);
    const parent = nodes[pending];
    const issue = parent && linkProblem(current, parent);
    const choose = (node: GraphNode, moveFocus = true) => {
        setFocus(nodes.indexOf(node));
        search("");
        select(-1);
        announce("");
        if (moveFocus) requestAnimationFrame(() => heading.current?.focus());
    };
    const play = (n: GraphNode) => onPlay(n.lesson.unit, n.lesson.topic);
    const record = (n: GraphNode, active: boolean) => {
        onRecord({ kind: "link", unit: lesson.unit, topic: lesson.topic,
            prerequisiteUnit: n.lesson.unit, prerequisiteTopic: n.lesson.topic, active });
        select(-1);
        announce((active ? "Linked " : "Removed ") + n.lesson.topic + ".");
    };
    const term = query.trim().toLowerCase();
    const matches = term ? nodes.filter((n) => title(n).toLowerCase().includes(term)) : [];
    const conflicts = nodes.filter((n) => n.conflicts.length);
    return <section class="knowledge-graph">
        <div class="card graph-controls">
            <input class="text" type="search" placeholder="Find a topic or unit" aria-label="Find a graph topic"
                value={query} onInput={(e) => search(e.currentTarget.value)} />
            {term && <div class="graph-matches">
                <span role="status" class="muted">{matches.length ? matches.length + " matching" : "No matching"} topics</span>
                {matches.map((n, i) => <button key={i} onClick={() => choose(n)}>{title(n)}<Status node={n} /></button>)}
            </div>}
            <select class="text" aria-label="Focus topic" value={nodes.indexOf(current)}
                onChange={(e) => choose(nodes[Number(e.currentTarget.value)], false)}>
                {nodes.map((n, i) => <option key={i} value={i}>{title(n)}</option>)}
            </select>
            <p class="muted">Arrows point from a foundation to a topic that uses it. Select a neighbor to explore its connections.</p>
        </div>
        <div class="card graph-view">
            <Branch group={current.parents} above choose={choose} />
            <div class="graph-focus">
                <span class="muted">{lesson.unit}</span>
                <h2 tabIndex={-1} ref={heading}>{lesson.topic}</h2>
                <Status node={current} />
                <button class="main" onClick={() => play(current)}>Study this topic</button>
            </div>
            <Branch group={current.children} above={false} choose={choose} />
            {!current.parents.length && !current.children.length &&
                <p class="muted graph-empty">No links yet. Use Edit prerequisites to connect related topics.</p>}
        </div>
        <div class="card graph-evidence">
            <h2>Evidence for {lesson.topic}</h2>
            <p>{progress.reason}</p>
            {progress.attempts > 0 && <div class="check-counts">
                <span><b>{progress.correct}/{progress.attempts}</b>Correct</span>
                <span><b>{progress.unsure}</b>Unsure</span>
                <span><b>{progress.distinct}</b>Distinct passes</span>
            </div>}
            <NextReview progress={progress} now={now} />
            {base && <button class="base-link" onClick={() => play(base)}>
                Study foundation · {base.lesson.topic}
                <span>{base.progress.mastery} · {base.progress.state === "new"
                    ? "Explore this supporting topic before continuing." : base.progress.reason}</span>
            </button>}
        </div>
        <details class="card graph-edit">
            <summary>Edit prerequisites</summary>
            <p class="muted">Link a topic that helps you understand {lesson.topic}. These suggestions never lock lessons or change your scores.</p>
            {current.parents.map((n, i) => <div class="row" key={i}>
                <span>{title(n)}</span>
                {current.custom.has(n)
                    ? <button class="link" aria-label={"Remove link to " + title(n)} onClick={() => record(n, false)}>Remove</button>
                    : <span class="pill">Course</span>}
            </div>)}
            {current.conflicts.map((n, i) => <div class="row" key={"conflict" + i}>
                <span>Cycle ignored · {title(n)}</span>
                <button class="link" onClick={() => record(n, false)}>Discard</button>
            </div>)}
            <select class="text" aria-label="Add prerequisite" value={pending} onChange={(e) => {
                select(Number(e.currentTarget.value));
                announce("");
            }}>
                <option value={-1}>Choose a prerequisite</option>
                {nodes.map((n, i) => n !== current && !current.parents.includes(n)
                    && <option key={i} value={i}>{title(n)}</option>)}
            </select>
            {issue && <p class="note bad" role="alert">{issue}</p>}
            <button class="plain" disabled={!parent || !!issue} onClick={() => record(parent, true)}>Add link</button>
            <span role="status" class="muted">{message}</span>
        </details>
        {conflicts.length > 0 && <div class="card">
            <p>Some links would create a cycle. Select a topic to review the ignored links.</p>
            {conflicts.map((n, i) => <button key={i} class="link" onClick={() => choose(n)}>{title(n)}</button>)}
        </div>}
    </section>;
}
