import { useEffect } from "preact/hooks";

import { chime } from "./sounds";

export type Mood = "smile" | "think" | "happy";

/** The mountain goat who climbs along: an original drawing. */
export const Guide = ({ mood = "smile", size = 72 }: { mood?: Mood; size?: number }) => (
    <svg class="guide" aria-hidden="true" width={size} height={size} viewBox="0 0 120 120">
        <path d="M42 34C34 22 24 18 14 22c9 1 14 8 17 20z" fill="#c79a63" /><path d="M78 34c8-12 18-16 28-12-9 1-14 8-17 20z" fill="#c79a63" />
        <path d="M30 48c-12-5-21-2-26 5 8 6 18 7 27 4z" fill="#e9e4f5" /><path d="M90 48c12-5 21-2 26 5-8 6-18 7-27 4z" fill="#e9e4f5" />
        <path d="M30 118c0-18 12-26 30-26s30 8 30 26z" fill="#fff" />
        <path d="M28 54c0-17 14-26 32-26s32 9 32 26c0 24-14 44-32 44S28 78 28 54z" fill="#fff" stroke="#e3def2" stroke-width="2" />
        <path d="M46 30c3-8 9-10 14-6 5-5 12-2 14 6-8 6-20 6-28 0z" fill="#efeaf9" />
        <ellipse cx="60" cy="80" rx="17" ry="13" fill="#f6dfd3" />
        <ellipse cx="54" cy="76" rx="2.4" ry="1.8" fill="#8b5e4d" /><ellipse cx="66" cy="76" rx="2.4" ry="1.8" fill="#8b5e4d" />
        <path d={mood === "think" ? "M54 85q6-3 12 0" : "M52 82q8 8 16 0"} stroke="#8b5e4d" stroke-width="2.6" fill="none" stroke-linecap="round" />
        {mood === "happy"
            ? <path d="M40 58q5-7 10 0M70 58q5-7 10 0" stroke="#231d3d" stroke-width="3.6" fill="none" stroke-linecap="round" />
            : <><circle cx="45" cy="57" r="5" fill="#231d3d" /><circle cx="75" cy="57" r="5" fill="#231d3d" />
                <circle cx="46.8" cy="55.2" r="1.7" fill="#fff" /><circle cx="76.8" cy="55.2" r="1.7" fill="#fff" /></>}
        <path d="M54 97q6 9 12 0l-6 13z" fill="#e3def2" />
        <path d="M34 98q26 14 52 0l3 11q-29 13-58 0z" fill="#ff7a45" /><path d="M76 106l10 12H72z" fill="#e85f2a" />
    </svg>
);

/** The goat jumps under falling confetti. Still for anyone who prefers less motion. */
export function Cheer() {
    useEffect(() => chime("cheer"), []);
    return <div class="cheer" aria-hidden="true"><span class="jump"><Guide mood="happy" size={150} /></span>
        {Array.from({ length: 22 }, (_, i) => <i key={i} style={{ left: `${(i * 41 + 7) % 100}%`, "--d": `${(i * 7) % 10 / 10}s`, "--r": `${i * 67}deg`, "--y": `${(i * 29) % 120}px` }} />)}
    </div>;
}
