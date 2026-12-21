import { useEffect, useId, useState } from "preact/hooks";

import { onSettings, settings } from "./settings";
import { chime } from "./sounds";

export type Mood = "smile" | "think" | "happy";
export const FRIENDS = [["panda", "Red panda"], ["kid", "Baby goat"], ["fox", "Fox cub"], ["penguin", "Penguin chick"]] as const;
export type Friend = (typeof FRIENDS)[number][0];

const Scarf = ({ fill = "#5b48dc", knot = "#4434b8" }: { fill?: string; knot?: string }) => <>
    <path d="M66 140q34 18 68 0l3 13q-37 18-74 0z" fill={fill} /><path d="M116 150l16-3 6 27-15-5z" fill={knot} />
</>;
const blush = (left: number, right: number, y: number) => [left, right].map((x) => <ellipse key={x} cx={x} cy={y} rx="9" ry="5.5" fill="#ff8f8f" opacity=".5" />);

/** The colours that shade each friend, light to dark. */
const SHADES: Record<Friend, [string, string][]> = {
    panda: [["#f58a4b", "#cf5522"], ["#6b3a30", "#40211d"]], kid: [["#ffffff", "#e6def5"]], fox: [["#ffb15c", "#ee7a22"]], penguin: [["#7f95c9", "#4a5c95"]],
};

/** Original drawings of the friends who climb along. */
function drawing(friend: Friend, mood: Mood, url: (n: number) => string) {
    const eyes = (left: number, right: number, y: number) => [left, right].map((x) => mood === "happy"
        ? <path key={x} d={`M${x - 11} ${y + 4}q11-15 22 0`} stroke="#2a1d2e" stroke-width="5.5" fill="none" stroke-linecap="round" />
        : <g key={x}><circle cx={x} cy={y} r="11" fill="#2a1d2e" /><circle cx={x + 3.5} cy={y - 4} r="4.2" fill="#fff" /><circle cx={x - 4} cy={y + 4} r="2" fill="#fff" opacity=".85" /></g>);
    const mouth = (y: number) => <path d={mood === "think" ? `M94 ${y + 3}q6-3 12 0` : `M92 ${y}q4 6 8 0q4 6 8 0`} stroke="#5a3036" stroke-width="3" fill="none" stroke-linecap="round" />;
    switch (friend) {
        case "panda": return <>
            
            <g><path d="M134 192c32 8 54-14 48-46-3-17-22-19-25-4-3 18-9 28-27 31z" fill={url(1)} /><path d="M183 158c-1 9-4 16-9 22l-17-12c3-4 4-8 5-13z" fill="#ffe2c4" /><path d="M161 189c-7 4-15 5-23 3l-3-17c7 0 12-2 16-5z" fill="#ffe2c4" /></g>
            <ellipse cx="100" cy="170" rx="38" ry="38" fill={url(2)} /><ellipse cx="80" cy="205" rx="17" ry="10" fill="#40211d" /><ellipse cx="120" cy="205" rx="17" ry="10" fill="#40211d" /><ellipse cx="64" cy="166" rx="10" ry="17" fill="#40211d" transform="rotate(18 64 166)" /><ellipse cx="136" cy="166" rx="10" ry="17" fill="#40211d" transform="rotate(-18 136 166)" />
            <circle cx="47" cy="47" r="22" fill="#fff0de" /><circle cx="153" cy="47" r="22" fill="#fff0de" /><circle cx="50" cy="50" r="14" fill="#7a3b2c" /><circle cx="150" cy="50" r="14" fill="#7a3b2c" />
            <path d="M100 30c44 0 68 26 68 60s-28 56-68 56-68-22-68-56 24-60 68-60z" fill={url(1)} />
            <path d="M34 100c8-10 24-8 30 4 5 12 2 28-6 34-14-8-24-22-24-38z" fill="#fff0de" /><path d="M166 100c-8-10-24-8-30 4-5 12-2 28 6 34 14-8 24-22 24-38z" fill="#fff0de" />
            <ellipse cx="70" cy="66" rx="11" ry="7" fill="#fff0de" transform="rotate(-18 70 66)" /><ellipse cx="130" cy="66" rx="11" ry="7" fill="#fff0de" transform="rotate(18 130 66)" />
            <ellipse cx="100" cy="117" rx="27" ry="20" fill="#fff6ea" />{eyes(70, 130, 91)}{blush(52, 148, 113)}<ellipse cx="100" cy="106" rx="8" ry="5.5" fill="#3a1f22" />{mouth(116)}<Scarf />
        </>;
        case "kid": return <>
            
            <ellipse cx="100" cy="172" rx="36" ry="36" fill={url(1)} /><rect x="70" y="184" width="20" height="26" rx="9" fill="#f3eefc" /><rect x="110" y="184" width="20" height="26" rx="9" fill="#f3eefc" /><path d="M70 203h20v2a7 7 0 0 1-7 7h-6a7 7 0 0 1-7-7zM110 203h20v2a7 7 0 0 1-7 7h-6a7 7 0 0 1-7-7z" fill="#8a6a55" />
            <path d="M74 38c-4-14-2-22 6-26 6 6 10 14 10 24zM126 38c4-14 2-22-6-26-6 6-10 14-10 24z" fill="#e0b27e" />
            <path d="M42 74C20 70 8 84 10 104c14 4 30-2 38-14z" fill="#ece4f8" /><path d="M158 74c22-4 34 10 32 30-14 4-30-2-38-14z" fill="#ece4f8" /><path d="M38 80c-11 0-18 7-19 17 9 0 18-4 23-11z" fill="#ffc3c8" /><path d="M162 80c11 0 18 7 19 17-9 0-18-4-23-11z" fill="#ffc3c8" />
            <path d="M100 30c40 0 60 26 60 58s-26 58-60 58-60-26-60-58 20-58 60-58z" fill={url(1)} stroke="#ddd3ef" stroke-width="2" />
            <circle cx="84" cy="38" r="13" fill="#fff" /><circle cx="102" cy="33" r="15" fill="#fff" /><circle cx="118" cy="39" r="12" fill="#fff" />
            <ellipse cx="100" cy="116" rx="26" ry="19" fill="#ffe3dc" />{eyes(70, 130, 88)}{blush(55, 145, 110)}<path d="M92 107q8-6 16 0q-3 7-8 7t-8-7z" fill="#e58a8a" />{mouth(117)}<Scarf fill="#ff7a45" knot="#e85f2a" />
        </>;
        case "fox": return <>
            
            <path d="M132 196c36 6 58-18 48-54-20 2-46 16-52 38z" fill={url(1)} /><path d="M180 142c4 14 3 26-3 36-8-4-16-12-20-23 7-6 15-11 23-13z" fill="#fff5e8" />
            <ellipse cx="100" cy="172" rx="36" ry="37" fill={url(1)} /><ellipse cx="100" cy="180" rx="21" ry="26" fill="#fff5e8" /><ellipse cx="80" cy="206" rx="16" ry="9" fill="#5a3329" /><ellipse cx="120" cy="206" rx="16" ry="9" fill="#5a3329" />
            <path d="M38 76 36 16c0-6 6-8 10-4l40 34zM162 76l2-60c0-6-6-8-10-4l-40 34z" fill={url(1)} /><path d="M46 62 45 32l25 19zM154 62l1-30-25 19z" fill="#5a3329" />
            <path d="M100 34c42 0 68 26 68 56 0 28-34 58-68 58S32 118 32 90c0-30 26-56 68-56z" fill={url(1)} /><path d="M33 98c22-8 48 2 67 22 19-20 45-30 67-22-5 26-36 50-67 50s-62-24-67-50z" fill="#fff5e8" />
            {eyes(68, 132, 92)}{blush(50, 150, 115)}<ellipse cx="100" cy="116" rx="8" ry="6" fill="#3a1f22" />{mouth(125)}<Scarf />
        </>;
        case "penguin": return <>
            
            <path d="M100 26c44 0 66 34 66 86 0 60-22 98-66 98s-66-38-66-98c0-52 22-86 66-86z" fill={url(1)} /><path d="M36 122c-16 14-22 34-16 52 12-2 22-14 26-30zM164 122c16 14 22 34 16 52-12-2-22-14-26-30z" fill="#4a5c95" />
            <path d="M100 72c12-22 52-20 52 14 0 22-8 30-8 40 8 12 10 26 8 40-4 24-22 38-52 38s-48-14-52-38c-2-14 0-28 8-40 0-10-8-18-8-40 0-34 40-36 52-14z" fill="#fff" />
            <path d="M92 28q2-14 12-16-2 8 4 10-6 2-6 8z" fill="#7f95c9" />{eyes(73, 127, 93)}{blush(60, 140, 115)}{mood === "think"
                ? <><path d="M61 77q9-8 20-4M139 71q-9-7-20 1" stroke="#2a1d2e" stroke-width="4" fill="none" stroke-linecap="round" /><path d="M89 110q11-8 22 0q-11 5-22 0z" fill="#ffa63d" /><path d="M95 121q6-3 12 0" stroke="#5a3036" stroke-width="3" fill="none" stroke-linecap="round" /></>
                : <path d="M88 107q12-9 24 0q-5 11-12 11t-12-11z" fill="#ffa63d" />}<ellipse cx="78" cy="208" rx="17" ry="8" fill="#ffa63d" /><ellipse cx="122" cy="208" rx="17" ry="8" fill="#ffa63d" /><Scarf fill="#ff5f7a" knot="#dd4260" />
        </>;
    }
}

/** The friend chosen in Settings. Small sizes show the head and shoulders. */
export function Guide({ mood = "smile", size = 72, friend }: { mood?: Mood; size?: number; friend?: Friend }) {
    const [, redraw] = useState(0);
    useEffect(() => onSettings(() => redraw((n) => n + 1)), []);
    const id = useId();
    const who = friend ?? settings.friend;
    return (
        <svg class="guide" data-friend={who} aria-hidden="true" width={size} height={size} viewBox={size < 70 ? "12 4 176 176" : "-11 0 222 222"}>
            <defs>{SHADES[who].map(([from, to], n) => <radialGradient key={n} id={`${id}-${n + 1}`} cx="38%" cy="28%" r="80%"><stop offset="0" stop-color={from} /><stop offset="1" stop-color={to} /></radialGradient>)}</defs>
            <ellipse cx="100" cy="213" rx="52" ry="7" fill="#000" opacity=".13" />
            {drawing(who, mood, (n) => `url(#${id}-${n})`)}
        </svg>
    );
}

/** The friend jumps under falling confetti. Still for anyone who prefers less motion. */
export function Cheer() {
    useEffect(() => chime("cheer"), []);
    return <div class="cheer" aria-hidden="true"><span class="jump"><Guide mood="happy" size={150} /></span>
        {Array.from({ length: 22 }, (_, i) => <i key={i} style={{ left: `${(i * 41 + 7) % 100}%`, "--d": `${(i * 7) % 10 / 10}s`, "--r": `${i * 67}deg`, "--y": `${(i * 29) % 120}px` }} />)}
    </div>;
}
