import { useEffect, useRef } from "preact/hooks";

import type { Bank } from "../core/types";
import type { Pack, TopicPack } from "../core/pack";
import type { Study } from "../core/rounds";
import type { SignalInput } from "../core/signals";
import type { Subject } from "../subjects/course";
import { LearningPlan } from "./profile";
import { KnowledgeGraph } from "./graph";
import { ScenarioStudio } from "./cases";
import { Icon } from "./parts";
import "./workspace.css";

const activities = [
    { id: "plan", label: "My plan", title: "My learning plan", path: "m3 6 1.5 1.5L7 4M10 6h11M3 13l1.5 1.5L7 11m3 2h11M3 20h4m3 0h8" },
    { id: "graph", label: "Knowledge graph", title: "Knowledge graph", path: "M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm14 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM10 8l-4 7m8-7 4 7M8 18h8" },
    { id: "scenarios", label: "Scenarios", title: "Scenario studio", path: "M4 4h6v5H4zM14 15h6v5h-6zM10 6.5h5a3 3 0 0 1 3 3v2M4 13v3a2 2 0 0 0 2 2h4m-2-2 2 2-2 2" },
] as const;
export type Activity = typeof activities[number]["id"];
interface Nav {
    active?: Activity;
    onOpen: (id: Activity) => void;
}

export function LearningNav({ active, onOpen }: Nav) {
    return <nav class="learning-nav" aria-label="Learning tools">
        {activities.map(({ id, label, path }) => <button key={id} aria-current={active === id ? "page" : undefined}
            class={id} onClick={() => onOpen(id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22" stroke="currentColor" fill="none" stroke-width="1.9"
                stroke-linecap="round" stroke-linejoin="round"><path d={path} /></svg>
            {label}
        </button>)}
    </nav>;
}

export function Workspace({ active, onOpen, onBack, backLabel, focus, ...props }: Required<Nav> & {
    focus?: TopicPack; onBack: () => void; backLabel: string; subject: Subject; bank: Bank; pack: Pack; study: Study;
    onPlay: (unit: string, topic: string) => void; onRecord: (s: SignalInput) => void;
}) {
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [active]);
    return <main class="page wide workspace">
        <header class="row">
            <button class="back-subject" onClick={onBack}><Icon name="back" /> {backLabel}</button>
            <span class="muted">{props.pack.subject}</span>
        </header>
        <LearningNav active={active} onOpen={onOpen} />
        <h1 tabIndex={-1} ref={heading}>{activities.find((a) => a.id === active)?.title}</h1>
        {active === "plan" && <LearningPlan {...props} />}
        {active === "graph" && <KnowledgeGraph {...props} initialLesson={focus} />}
        {active === "scenarios" && <ScenarioStudio {...props} />}
    </main>;
}
