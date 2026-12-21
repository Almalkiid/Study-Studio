import { useEffect, useState } from "preact/hooks";

import { cardImage, type Card } from "../core/pack";
import type { Question } from "../core/types";
import { Icon } from "./parts";

const synth = typeof speechSynthesis === "undefined" ? undefined : speechSynthesis;
/** Only voices on this device: some browsers send the text to a server for the others. */
const localVoice = () => {
    const own = synth?.getVoices().filter((v) => v.localService && v.lang.startsWith("en")) ?? [];
    return own.find((v) => v.default) ?? own.find((v) => v.lang === navigator.language) ?? own[0];
};

let speaking: string | null = null;
let utterance: SpeechSynthesisUtterance | undefined;
const listeners = new Set<() => void>();
const tell = (text: string | null) => { speaking = text; for (const f of listeners) f(); };

export function stopSpeech() {
    if (speaking === null) return;
    utterance = undefined;
    tell(null);
    synth?.cancel();
}

export function speak(text: string) {
    const voice = localVoice();
    if (!synth || !voice) return;
    stopSpeech();
    const words = new SpeechSynthesisUtterance(text);
    words.voice = voice;
    words.lang = voice.lang;
    // A late end from an earlier reading must not close this one
    utterance = words;
    words.onend = words.onerror = () => { if (utterance === words) tell(null); };
    tell(text);
    synth.speak(words);
}

/** Whether this device can read English aloud. Browsers find their voices a moment after the page opens. */
export function useVoice() {
    const [ready, setReady] = useState(localVoice() !== undefined);
    useEffect(() => {
        const update = () => setReady(localVoice() !== undefined);
        update();
        synth?.addEventListener("voiceschanged", update);
        return () => synth?.removeEventListener("voiceschanged", update);
    }, []);
    return ready;
}

const list = (options: string[]) => options.map((o, i) => `${"ABCDEFGH"[i]}. ${o}`).join(". ");
const gap = (text: string) => text.replace(/_{2,}/g, "blank");
export const questionText = (q: Question) => gap(`${q.text} ${list(q.options)}`);
export function cardText(card: Card) {
    const image = card.id.endsWith("#blank") ? cardImage(card) : undefined;
    // The caption around the gap, because the drawing is the question
    const caption = image && [...new DOMParser().parseFromString(image, "image/svg+xml").querySelectorAll("text")]
        .map((t) => t.textContent ?? "").find((t) => t.includes("__"));
    return gap([card.prompt, caption, card.kind === "explain" ? "" : list(card.choices)].filter(Boolean).join(" "));
}

/** Reads the text aloud, or stops. Leaving the screen stops it too. */
export function Speak({ text, label }: { text: string; label: string }) {
    const [on, setOn] = useState(speaking === text);
    const voice = useVoice();
    useEffect(() => {
        const update = () => setOn(speaking === text);
        listeners.add(update);
        update();
        return () => { listeners.delete(update); if (speaking === text) stopSpeech(); };
    }, [text]);
    if (!voice) return null;
    return <button class="speak" aria-label={on ? "Stop reading" : label} onClick={() => on ? stopSpeech() : speak(text)}><Icon name={on ? "stop" : "sound"} /></button>;
}
