import { useState } from "preact/hooks";

import { chime } from "./sounds";
import { Choices, saveFile } from "./parts";
import { useVoice } from "./speech";

/** Choices for this device only. They are never part of the study record. */
export interface Settings { sounds: boolean; read: boolean; text: 100 | 115 | 130; reminder: string }
const KEY = "study-studio:settings";
const DEFAULTS: Settings = { sounds: false, read: false, text: 100, reminder: "19:00" };

function load(): Settings {
    try {
        const s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
        return { sounds: s.sounds === true, read: s.read === true, text: s.text === 115 || s.text === 130 ? s.text : 100,
            reminder: /^([01]\d|2[0-3]):[0-5]\d$/.test(s.reminder ?? "") ? s.reminder! : DEFAULTS.reminder };
    } catch {
        return DEFAULTS;
    }
}

export let settings = load();
/** Sizes are in rem, so the text also follows the browser's own text size. */
const applyText = () => { document.documentElement.style.fontSize = settings.text === 100 ? "" : `${settings.text}%`; };
applyText();

function change(patch: Partial<Settings>) {
    settings = { ...settings, ...patch };
    applyText();
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* A private window keeps them until it closes */ }
}

/** A daily event that repeats at the same local time. The fixed UID lets a calendar replace the old time. */
export function reminderFile(time: string, now: Date): string {
    const two = (n: number) => String(n).padStart(2, "0");
    const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
    const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Study Studio//Reminder//EN", "BEGIN:VEVENT", "UID:daily-reminder@study-studio",
        `DTSTAMP:${stamp}`, `DTSTART:${day}T${time.replace(":", "")}00`, "DURATION:PT5M", "RRULE:FREQ=DAILY", "TRANSP:TRANSPARENT",
        "SUMMARY:A few minutes of Study Studio", "DESCRIPTION:One question is enough for today.",
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:A few minutes of Study Studio", "TRIGGER:PT0M", "END:VALARM",
        "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

export function SettingsCard() {
    const [now, setNow] = useState(settings);
    const set = (patch: Partial<Settings>) => { change(patch); setNow(settings); };
    const voice = useVoice();
    return (
        <details class="card settings-card" id="settings">
            <summary>Settings</summary>
            <Choices label="Text size" value={now.text} options={[[100, "Standard"], [115, "Large"], [130, "Larger"]]} onPick={(text) => set({ text })} />
            <label class="tick"><input type="checkbox" checked={now.sounds} onChange={(e) => {
                set({ sounds: e.currentTarget.checked });
                chime("right");
            }} /><span class="stack"><b>Sounds</b><span class="muted">Soft notes for right, wrong and a finished goal</span></span></label>
            <label class="tick"><input type="checkbox" checked={now.read && voice} disabled={!voice} onChange={(e) => set({ read: e.currentTarget.checked })} />
                <span class="stack"><b>Read cards aloud</b><span class="muted">{voice ? "Reads each new card. The speaker button works either way." : "This browser has no English voice on this device."}</span></span></label>
            <div class="stack" style={{ gap: "10px" }}>
                <label class="field"><b>Daily reminder</b><input class="time" type="time" value={now.reminder}
                    onChange={(e) => { if (e.currentTarget.value) set({ reminder: e.currentTarget.value }); }} /></label>
                <span class="muted">A closed website cannot remind you, so this adds a daily event to your calendar. Delete the event to stop it.</span>
                <button class="plain" onClick={() => void saveFile("Study Studio reminder.ics", reminderFile(now.reminder, new Date()))}>Add to my calendar</button>
            </div>
        </details>
    );
}
