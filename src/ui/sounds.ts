import { settings } from "./settings";

/** Start, length and pitch of each note, made here rather than played from a file. */
const TUNES = {
    right: [[0, 0.16, 659], [0.1, 0.28, 880]],
    wrong: [[0, 0.3, 294]],
    cheer: [[0, 0.16, 523], [0.11, 0.16, 659], [0.22, 0.16, 784], [0.33, 0.5, 1047]],
};
let audio: AudioContext | undefined;

/** Plays nothing unless sounds are turned on. */
export function chime(tune: keyof typeof TUNES) {
    if (!settings.sounds || typeof AudioContext === "undefined") return;
    audio ??= new AudioContext();
    void audio.resume();
    for (const [start, length, pitch] of TUNES[tune]) {
        const at = audio.currentTime + start;
        const note = audio.createOscillator();
        const level = audio.createGain();
        note.type = "sine";
        note.frequency.value = pitch;
        level.gain.setValueAtTime(0, at);
        level.gain.linearRampToValueAtTime(0.12, at + 0.02);
        level.gain.exponentialRampToValueAtTime(0.001, at + length);
        note.connect(level).connect(audio.destination);
        note.start(at);
        note.stop(at + length);
    }
}
