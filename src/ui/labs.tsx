import { useState } from "preact/hooks";
import { cart, waits, waitTimes } from "../core/labs";
import { IconButton } from "./parts";
import "./labs.css";

export function Lab({ subject, onClose }: { subject: "statistics" | "physics"; onClose: () => void }) {
    const stats = subject === "statistics";
    return (
        <main class="page lab">
            <header class="row">
                <IconButton name="back" label="Back to subject" onClick={onClose} />
                <span class="mode">{stats ? "Statistics" : "Physics"} lab</span>
            </header>
            {stats ? <Outliers /> : <Forces />}
        </main>
    );
}

function Slider({ name, unit, min, max, value, set }: {
    name: string; unit: string; min: number; max: number; value: number; set: (n: number) => void;
}) {
    return (
        <label class="lab-slider">
            <span class="row">{name}<b>{value} {unit}</b></span>
            <input type="range" min={min} max={max} value={value} aria-label={name}
                aria-valuetext={value + " " + unit} onInput={(e) => set(e.currentTarget.valueAsNumber)} />
            <span class="row muted"><span>{min} {unit}</span><span>{max} {unit}</span></span>
        </label>
    );
}

function Outliers() {
    const [last, setLast] = useState(8);
    const { values, sum, mean, median } = waitTimes(last);
    const x = (minutes: number) => 20 + minutes * 10;
    return (
        <>
            <h1>One long wait</h1>
            <p>Five people wait for a bus. What happens to the mean and median if the last person waits longer?</p>
            <section class="hero lab-plot">
                <div class="row" aria-live="polite">
                    <div class="stack">▼ Mean<b>{mean} min</b></div>
                    <div class="stack">◆ Median<b>{median} min</b></div>
                </div>
                <svg viewBox="0 0 320 110" role="img" aria-label={`Waits in minutes: ${values.join(", ")}. Mean ${mean}, median ${median}.`}>
                    <path d="M20 80H300" stroke="#909bb4" />
                    {Array.from({ length: 8 }, (_, i) => (
                        <g key={i} transform={`translate(${x(4 * i)} 80)`}>
                            <path d="M0 0v5" stroke="#909bb4" />
                            <text y="22">{i * 4}</text>
                        </g>
                    ))}
                    <path transform={`translate(${x(mean)} 8)`} d="M-7 0H7L0 10Z" fill="var(--one)" />
                    <path d={`M${x(mean)} 16v24`} stroke="var(--one)" stroke-width="2" stroke-dasharray="3 3" />
                    <path transform={`translate(${x(median)} 64)`} d="M0 -7L7 0 0 7 -7 0Z" fill="var(--gold)" />
                    {waits.map((v) => <circle key={v} cx={x(v)} cy="40" r="4" fill="white" />)}
                    <circle cx={x(last)} cy="40" r="4" fill="var(--one)" />
                    <circle cx={x(last)} cy="40" r="8" fill="none" stroke="var(--one)" />
                </svg>
                <span>Wait times in minutes · {values.join(", ")}</span>
            </section>
            <section class="card">
                <Slider name="Longest wait" unit="min" min={8} max={28} value={last} set={setLast} />
                <p>The mean is {sum} ÷ 5 = <b>{mean} min</b>. The middle wait stays at <b>{median} min</b> because only the largest value changes.</p>
            </section>
            <p role="status" class={mean === 9 ? "note good" : "note"}>
                {mean === 9 ? "Exactly! The extra 15 minutes raised the mean by 3 minutes and left the median unchanged."
                    : "Can you make the mean 9 minutes without changing the median?"}
            </p>
            <button class="plain" onClick={() => setLast(8)}>Reset experiment</button>
        </>
    );
}

function Forces() {
    const [force, setForce] = useState(6);
    const [mass, setMass] = useState(2);
    const [doubled, setDoubled] = useState(false);
    const change = (f: number, m: number) => {
        setForce(f);
        setMass(m);
        if (f === 6 && m === 4) setDoubled(true);
    };
    const { acceleration, direction } = cart(force, mass);
    const rounded = Number(acceleration.toFixed(2));
    return (
        <>
            <h1>Push a cart</h1>
            <p>{doubled ? "At 6 N, doubling the mass halved the acceleration from 3 to 1.5 m/s². Now try pushing left."
                : "Hold the force at 6 N and increase the mass from 2 kg to 4 kg. What happens to acceleration?"}</p>
            <section class="hero lab-plot">
                <div class="row" aria-live="polite">
                    <div class="stack">Acceleration<b>{rounded} m/s²</b></div>
                    <div class="stack">Direction<b>{direction[0].toUpperCase() + direction.slice(1)}</b></div>
                </div>
                <svg viewBox="0 0 320 136" role="img" aria-label={`${mass} kg cart. Horizontal net force ${force} N. Acceleration ${rounded} metres per second squared.`}>
                    <path d="M6 122H314" stroke="#909bb4" stroke-width="2" />
                    {force !== 0 && (
                        <g transform={`translate(160 22) scale(${Math.sign(force)} 1)`} fill="var(--one)">
                            <path d={`M0 -3H${Math.abs(force) * 11 - 9}v-6l9 9 -9 9v-6H0Z`} />
                        </g>
                    )}
                    <circle cx="160" cy="22" r="4" fill="var(--one)" />
                    <path d="M160 30V53" stroke="#909bb4" stroke-dasharray="3 3" />
                    <path d="M111 55H209L200 92H120Z" fill="var(--gold)" />
                    <text x="160" y="79" class="lab-mass">{mass} kg</text>
                    <rect x="100" y="92" width="120" height="10" rx="5" fill="var(--one)" />
                    {[124, 196].map((cx) => (
                        <g key={cx}><circle cx={cx} cy="110" r="11" fill="#10182d" stroke="white" stroke-width="2" />
                            <circle cx={cx} cy="110" r="4" fill="#909bb4" /></g>
                    ))}
                </svg>
                <span>Net force {force} N · Positive points right</span>
            </section>
            <section class="card">
                <Slider name="Net force" unit="N" min={-12} max={12} value={force} set={(n) => change(n, mass)} />
                <Slider name="Total mass" unit="kg" min={1} max={6} value={mass} set={(n) => change(force, n)} />
                <p><b>a = F / m</b> · {force} N ÷ {mass} kg {acceleration === rounded ? "=" : "≈"} {rounded} m/s².
                    {force === 0 ? " With zero net force, velocity stays constant." : " Acceleration points in the direction of net force."}</p>
            </section>
            <p role="status" class={doubled && acceleration === -3 ? "note good" : "note"}>
                {!doubled ? "Try 6 N and 4 kg to compare with the starting acceleration of 3 m/s²."
                    : acceleration === -3 ? "Exactly! At this mass, that force gives 3 m/s² to the left."
                    : "Can you produce an acceleration of 3 m/s² to the left?"}
            </p>
            <button class="plain" onClick={() => { change(6, 2); setDoubled(false); }}>Reset experiment</button>
        </>
    );
}
