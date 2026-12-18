import { useId, useState } from "preact/hooks";
import type { Card, TopicPack } from "../core/pack";
import { simulate, simulationFor, sourcePieces, type Experiment, type Plot } from "../core/simulations";
import { Icon } from "./parts";
import "./simulations.css";

const cyan = "#7de8fa";
const gold = "#ffd385";
const axis = "#8e9ab2";

function Arrow({ from, to, y, color }: { from: number; to: number; y: number; color: string }) {
    if (to === from) return null;
    const d = Math.abs(to - from);
    const h = Math.min(d, 7);
    return <g transform={`translate(${from} ${y}) scale(${Math.sign(to - from)} 1)`} fill={color}>
        <rect y="-2" width={d - h} height="4" /><path d={`M${d - h} -6L${d} 0L${d - h} 6Z`} />
    </g>;
}

/** The live readouts and text underneath give the same information without graphics. */
function Drawing({ plot: p }: { plot: Plot }) {
    switch (p.kind) {
        case "wait": {
            const x = (n: number) => 10 + n * 9;
            return <>
                <path d="M10 42H262" stroke={axis} />
                {p.values.map((n) => <circle key={n} cx={x(n)} cy="42" r="4" fill="white" />)}
                <path d={`M${x(p.mean)} 34l-6 -10h12Z`} fill={cyan} />
                <path d={`M${x(p.median)} 50l6 6 -6 6 -6 -6Z`} fill={gold} />
                {[0, 14, 28].map((n) => <text key={n} x={x(n)} y="65">{n}</text>)}
            </>;
        }
        case "ranges":
            return <>{[[2, 3, 5, 7, 10], [4, 5, 6, 7, p.high]].map((values, i) =>
                <g key={i} transform={`translate(0 ${20 + i * 32})`}>
                    <text x="11" y="5">{i ? "B" : "A"}</text>
                    <path d="M30 0H260" stroke={axis} />
                    <path d={`M${30 + values[0] * 14} 0H${30 + values[4] * 14}`} stroke={i ? gold : cyan} stroke-width="4" />
                    {values.map((v) => <circle key={v} cx={30 + v * 14} cy="0" r="5" fill="white" />)}
                </g>)}</>;
        case "ratio":
            return <>{Array.from({ length: p.total }, (_, i) => <g key={i} transform={`translate(${18 + (i % 10) * 26} ${23 + Math.floor(i / 10) * 28})`}>
                <circle r="10" stroke={cyan} fill={i < p.marked ? cyan : "none"} />
                {i < p.marked && <path d="M-5 0l3 3 6 -6" stroke="#12243e" stroke-width="2" fill="none" />}
            </g>)}</>;
        case "wheel":
            return <>{Array.from({ length: 8 }, (_, i) =>
                <path key={i} transform={`translate(136 36) rotate(${45 * i})`} d="M0 0V-35A35 35 0 0 1 24.749 -24.749Z"
                    fill={i < p.gold ? gold : cyan} stroke="#12243e" stroke-width="1.5" />)}</>;
        case "draws":
            return <>{Array.from({ length: 36 }, (_, i) =>
                <rect key={i} x={104 + (i % 6) * 11} y={4 + Math.floor(i / 6) * 11} width="9" height="9" rx="2"
                    fill={i % 6 < p.gold && i < p.gold * 6 ? gold : "#445477"} />)}</>;
        case "comparison":
            return <>{[p.reference, p.observed].map((value, i) => <g key={i} transform={`translate(8 ${14 + 30 * i})`}>
                <rect width="256" height="13" rx="6" fill="#394965" />
                <rect width={256 * value / p.limit} height="13" rx="6" fill={i ? gold : cyan} />
            </g>)}</>;
        case "route": {
            const tick = 236 / p.maxBack;
            const start = 254 - p.outward * tick;
            const end = 254 - p.back * tick;
            return <>
                <path d={`M${start} 4V50M254 4V50`} stroke={axis} stroke-dasharray="2 3" />
                <Arrow from={start} to={254} y={12} color={cyan} />
                <Arrow from={254} to={end} y={34} color={gold} />
                <circle cx={end} cy="34" r="4" fill="white" />
                <text x={start} y="66">Start</text><text x="246" y="66">Turn</text>
            </>;
        }
        case "velocity":
            return <>
                <path d="M42 3V66M42 40H263" stroke={axis} />
                <text x="20" y="14">12</text><text x="20" y="45">0</text><text x="20" y="67">−8</text>
                <text x="144" y="66">Time 0 to 4 s</text>
                <path d={`M42 30L254 ${40 - 2.5 * p.final}`} stroke={gold} stroke-width="3" />
                <circle cx="42" cy="30" r="4" fill={cyan} /><circle cx="254" cy={40 - 2.5 * p.final} r="4" fill={gold} />
            </>;
        case "push":
            return <>
                <path d="M8 58H264" stroke={axis} />
                <rect x="106" y="14" width="60" height="44" rx="8" fill="#435478" />
                <text x="136" y="41">{p.mass ? p.mass + " kg" : "Sled"}</text>
                <Arrow from={106} to={106 - p.left * 100 / p.max} y={36} color={cyan} />
                <Arrow from={166} to={166 + p.right * 100 / p.max} y={36} color={gold} />
            </>;
        case "pair":
            return <>
                <circle cx="109" cy="36" r="17" fill={cyan} /><circle cx="151" cy="36" r="24" fill={gold} />
                <Arrow from={92} to={92 - p.force * 0.55} y={36} color={cyan} />
                <Arrow from={175} to={175 + p.force * 0.55} y={36} color={gold} />
            </>;
    }
}

function GuidedLab({ experiment }: { experiment: Experiment }) {
    const initial = () => experiment.controls.map((d) => d.initial);
    const [values, setValues] = useState(initial);
    const state = simulate(experiment, values);
    return <>
        <p>{experiment.task}</p>
        <div class="sim-plot">
            <div aria-live="polite">
                {[state.left, state.right].map(([label, result]) =>
                    <span key={label}>{label}<b>{result}</b></span>)}
            </div>
            <svg aria-hidden="true" viewBox="0 0 272 72"><Drawing plot={state.plot} /></svg>
        </div>
        {experiment.controls.map(({ min, max, step, label, unit }, i) => (
            <label class="sim-control" key={label}>
                <span>{label}<b>{values[i]} {unit}</b></span>
                <input type="range" min={min} max={max} step={step} aria-label={label} value={values[i]}
                    aria-valuetext={`${values[i]} ${unit}`.trim()}
                    onInput={(e) => setValues(values.map((v, j) => i === j ? e.currentTarget.valueAsNumber : v))} />
            </label>
        ))}
        <p role="status" class={state.solved ? "sim-hit" : ""}>{state.solved && <b>Target reached! </b>}{state.explanation}</p>
        <button type="button" class="sim-reset" onClick={() => setValues(initial())}>Reset simulation</button>
    </>;
}

function Rebuild({ card }: { card: Card }) {
    const [count, advance] = useState(0);
    const [miss, warn] = useState(false);
    const pieces = sourcePieces(card);
    const book = card.id.startsWith("book/");
    const complete = count === pieces.length;
    // Identical chunks share a button, so choosing either copy never produces a false rejection.
    const choices = [...new Set(pieces.slice(count))].sort((a, b) => a.localeCompare(b));
    if (count === 0 && choices.length > 1 && choices.every((part, i) => part === pieces[i])) choices.reverse();
    return <>
        <p>{book ? "Rebuild the excerpt from memory." : "Put the explanation back in its original order."}
            {book ? " " + card.why.split(" · ")[0] : card.page && ` See page ${card.page}.`}</p>
        <div class="sim-recall" aria-live="polite">{pieces.slice(0, count).join(" ") || "Choose the opening phrase."}</div>
        {choices.map((part) => <button class="sim-piece" type="button" key={part} onClick={() => {
            const right = part === pieces[count];
            warn(!right);
            if (right) advance(count + 1);
        }}>{part}</button>)}
        <p role="status" class={complete ? "sim-hit" : ""}>{complete ? (book ? "Excerpt restored." : "Explanation restored.") : miss
            ? "That comes later in the explanation. Try a different phrase." : `${count} of ${pieces.length} in place`}</p>
        <button type="button" class="sim-reset" onClick={() => { advance(0); warn(false); }}>Start over</button>
    </>;
}

export function LessonLab({ topic, card }: { topic: TopicPack; card?: Card }) {
    const [open, setOpen] = useState(false);
    const panel = useId();
    const experiment = simulationFor(topic);
    const source = card ?? topic.cards.find((c) => c.kind === "explain");
    if (!experiment && (!source || sourcePieces(source).length < 2)) return null;
    const excerpt = !experiment && source?.id.startsWith("book/");
    return (
        <section class={excerpt ? "lesson-lab sim-excerpt" : "lesson-lab"}>
            <button type="button" class="lesson-lab-toggle" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
                <Icon name="spark" /><span>{experiment?.title ?? (excerpt ? "Rebuild the excerpt" : "Rebuild the explanation")}</span><Icon name="next" />
            </button>
            <div id={panel} class="sim-panel" hidden={!open}>
                {open && (experiment ? <GuidedLab experiment={experiment} /> : <Rebuild card={source!} />)}
            </div>
        </section>
    );
}
