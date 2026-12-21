import type { ComponentChildren } from "preact";
import { useId } from "preact/hooks";

import type { Verdict } from "../core/score";

const PATHS = {
    close: "M6 6l12 12M18 6 6 18", back: "M19 12H5M11 6l-6 6 6 6", next: "m9 6 6 6-6 6",
    add: "M12 5v14M5 12h14", file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
    spark: "M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8zM19 16v5M16.5 18.5h5",
    retest: "M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5",
    book: "M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6",
    save: "M12 4v11M7 10l5 5 5-5M5 20h14", restore: "M12 20V9M7 14l5-5 5 5M5 4h14",
    sound: "M4 9v6h4l5 4V5L8 9zM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11", stop: "M6 6h12v12H6z",
    settings: "M4 7h10M18 7h2M4 17h2M10 17h10M18 7a2 2 0 1 0-4 0 2 2 0 0 0 4 0M10 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0",
};

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round"><path d={PATHS[name]} /></svg>
);

export const IconButton = (p: { name: keyof typeof PATHS; label: string; onClick: () => void }) => (
    <button class="icon" aria-label={p.label} onClick={p.onClick}><Icon name={p.name} /></button>
);

/** Every dot is a question. Answered ones fill it from the centre, in the order they were answered. */
export function Bloom({ total, marks }: { total: number; marks: boolean[] }) {
    const id = useId();
    const gap = 94 / Math.sqrt(total);
    const size = Math.min(gap, gap * 0.6 + 2);
    const dots = (mark: boolean | undefined) => Array.from({ length: total }, (_, i) => {
        if (marks[i] !== mark) return "";
        const far = gap * Math.sqrt(i + 0.5);
        const turn = i * 2.399963; // The golden angle, which spaces the dots evenly
        return `M${(far * Math.cos(turn)).toFixed(2)} ${(far * Math.sin(turn)).toFixed(2)}h0`;
    }).join("");
    const right = dots(true);
    const paint = `url(#${id})`;
    return (
        <svg class="bloom" aria-hidden="true" viewBox="-100 -100 200 200" fill="none" stroke-linecap="round">
            <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="100">
                <stop offset="0" stop-color="var(--one)" /><stop offset="1" stop-color="var(--two)" />
            </radialGradient>
            <path d={dots(undefined)} stroke={paint} stroke-width={size * 0.85} opacity={marks.length === 0 ? 0.95 : 0.75} />
            <path d={right} stroke={paint} stroke-width={size * 2.2} opacity="0.16" />
            <path d={right} stroke="var(--lit)" stroke-width={size * 1.2} />
            {/* A miss is a ring, so it does not rely on colour */}
            <path d={dots(false)} stroke="var(--miss)" stroke-width={size * 1.2} />
            <path d={dots(false)} stroke="#2c2163" stroke-width={size * 0.6} />
        </svg>
    );
}

export const tone = (v: Verdict) => ({ Ready: "good", Almost: "ok", "Not yet": "low", "Not enough yet": "" })[v];
export const Pill = ({ verdict }: { verdict: Verdict }) => <span class={`pill ${tone(verdict)}`}>{verdict}</span>;
export const Bar = ({ value, tone }: { value: number; tone: string }) => (
    <div class={`bar ${tone}`}><i style={{ width: `${value}%` }} /></div>
);

export function Choices<T extends string | number>(p: { label: string; value: T; options: [T, string][]; onPick: (value: T) => void }) {
    return (
        <div class="stack" role="group" aria-label={p.label} style={{ gap: "8px" }}>
            <b>{p.label}</b>
            <div class="choices">
                {p.options.map(([value, text]) => (
                    <button key={value} aria-pressed={value === p.value} onClick={() => p.onPick(value)}>{text}</button>
                ))}
            </div>
        </div>
    );
}

export function FileButton(p: {
    id: string; accept: string; multiple?: boolean; class: string; disabled?: boolean;
    onFiles: (files: File[]) => void; children: ComponentChildren;
}) {
    return (
        <div>
            <input class="file" id={p.id} type="file" accept={p.accept} multiple={p.multiple} disabled={p.disabled}
                onChange={(e) => {
                    const files = [...(e.currentTarget.files ?? [])];
                    e.currentTarget.value = "";
                    if (files.length > 0) p.onFiles(files);
                }} />
            <label class={p.class} for={p.id}>{p.children}</label>
        </div>
    );
}

/** Hands a file to the person: the share sheet where the device offers one, a download link otherwise. */
export async function saveFile(name: string, text: string): Promise<void> {
    const file = new File([text], name, { type: name.endsWith(".md") ? "text/markdown" : name.endsWith(".ics") ? "text/calendar" : "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });
            return;
        } catch (error) {
            // Closing the share sheet is a choice, not a failure
            if (error instanceof DOMException && error.name === "AbortError") return;
        }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
