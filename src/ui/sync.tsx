import { useEffect, useRef, useState } from "preact/hooks";
import type { Study } from "../core/rounds";
import { newPairingKey, sameProgress, syncProgress, type SyncSettings } from "../core/sync";
import type { Bank } from "../core/types";
import "./sync.css";

interface Connection {
    settings: SyncSettings;
    auto: boolean;
    at: number;
}

// Returning from a lesson remounts the map. Keep a connection until disconnection or page reload.
const sessions = new Map<string, Connection>();
const controls = { text: { type: "text" }, password: { type: "password" }, url: { type: "url" } } as const;
const empty = (): SyncSettings => ({ folder: "", username: "", password: "", key: "" });
const stamp = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });

export function ProgressSync({ subject, bank, study, onMerge }: {
    subject: string; bank?: Bank | null; study: Study; onMerge: (incoming: Study) => void;
}) {
    const [connection, setConnection] = useState(() => sessions.get(subject));
    const [settings, setSettings] = useState<SyncSettings>(empty);
    const [generated, setGenerated] = useState(false);
    const [saved, setSaved] = useState(false);
    const [show, setShow] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const running = useRef<AbortController | null>(null);
    const synced = useRef<Study | null>(null);
    const latest = useRef({ study, onMerge });
    latest.current = { study, onMerge };

    function remember(next: Connection) {
        sessions.set(subject, next);
        setConnection(next);
    }
    function cancel() {
        running.current?.abort();
        running.current = null;
        setBusy(false);
    }
    function pause() {
        cancel();
        if (connection?.auto) remember({ ...connection, auto: false });
    }
    function clear() {
        cancel();
        sessions.delete(subject);
        setConnection(undefined);
        setSettings(empty());
        setGenerated(false);
        setSaved(false);
        setShow(false);
        setError("");
        synced.current = null;
    }
    function update(field: keyof SyncSettings, value: string) {
        setError("");
        setSettings((s) => ({ ...s, [field]: value, ...(field === "folder" && { password: "" }) }));
        if (field === "key") {
            setSaved(false);
            setGenerated(false);
        }
    }

    async function sync() {
        if (running.current) return;
        const controller = new AbortController();
        running.current = controller;
        const config = connection?.settings ?? settings;
        const before = latest.current.study;
        setError("");
        setBusy(true);
        try {
            const result = await syncProgress(config, subject, before, {
                bank, signal: controller.signal, create: !connection && generated && saved,
            });
            if (controller.signal.aborted) return;
            remember({ settings: config, auto: connection?.auto ?? false, at: Date.now() });
            setSettings(empty());
            setShow(false);
            synced.current = result;
            if (!sameProgress(before, result)) latest.current.onMerge(result);
        } catch (err) {
            if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Sync failed. Try again.");
        } finally {
            if (running.current === controller) {
                running.current = null;
                setBusy(false);
            }
        }
    }

    useEffect(() => () => { running.current?.abort(); }, []);
    useEffect(() => {
        if (!connection?.auto) return;
        const resume = () => { if (document.visibilityState === "visible") void sync(); };
        document.addEventListener("visibilitychange", resume);
        window.addEventListener("online", resume);
        const timer = !busy && !error && (!synced.current || !sameProgress(synced.current, study))
            ? window.setTimeout(resume, 500) : undefined;
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", resume);
            window.removeEventListener("online", resume);
        };
    }, [connection, study, busy, error, bank]);

    const input = (field: keyof SyncSettings, label: string, type: keyof typeof controls = "text", placeholder = "") => (
        <label class="stack">{label}
            <input class="text" {...controls[type]} value={settings[field]} disabled={busy} placeholder={placeholder}
                autoComplete="off" autoCapitalize="none" spellcheck={false}
                onFocus={(e) => { if (field === "key" && generated) e.currentTarget.select(); }}
                onInput={(e) => update(field, field === "password" ? e.currentTarget.value : e.currentTarget.value.trim())} />
        </label>
    );

    return (
        <details class="card progress-sync">
            <summary>Sync across devices
                <span class="muted">{busy ? "Syncing…" : error ? "Check connection"
                    : connection ? (connection.auto ? "Auto this session" : "Paired") : "Optional · WebDAV"}</span>
            </summary>
            <div class="sync-panel">
                {connection ? <>
                    <p>Paired with <b>{new URL(connection.settings.folder).host}</b> for this subject until you reload or disconnect.</p>
                    <label class="tick">
                        <input type="checkbox" checked={connection.auto} disabled={busy}
                            onChange={() => remember({ ...connection, auto: !connection.auto })} />
                        Sync automatically on the subject map when I return, make progress or reconnect.
                    </label>
                </> : <>
                    <p>Merge this subject’s progress between devices. Your browser encrypts the record before upload. Books, cards and question files stay local.</p>
                    <details class="sync-help">
                        <summary>How to pair devices</summary>
                        <ol>
                            <li>Use a private WebDAV folder you trust. Use a separate app password with access only to that folder.</li>
                            <li>On the first device, create a key. Save it in a password manager and choose <b>Sync now</b>.</li>
                            <li>On the second device, open the same course. Import the same source files if needed. Enter the same folder, sign in and paste your saved key. Choose <b>Sync now</b>.</li>
                        </ol>
                        <p>WebDAV must support conditional writes, strong ETags and browser access (CORS). The app keeps credentials and keys in memory until you disconnect or reload. Lost keys cannot be recovered.</p>
                    </details>
                    {input("folder", "WebDAV folder", "url", "https://example.org/dav/study/")}
                    {input("username", "WebDAV username")}
                    {input("password", "WebDAV app password", "password")}
                    {input("key", "Pairing key", show ? "text" : "password", "Paste the key or create one")}
                </>}
                {show && connection && <label class="stack">Pairing key
                    <input class="text" readOnly value={connection.settings.key} onFocus={(e) => e.currentTarget.select()} />
                </label>}
                <div class="sync-links">
                    {!connection && !settings.key && <button class="link" disabled={busy} onClick={() => {
                        setSettings({ ...settings, key: newPairingKey() });
                        setGenerated(true);
                        setSaved(false);
                        setShow(true);
                        setError("");
                    }}>Create pairing key</button>}
                    {(connection || settings.key) && <button class="link" onClick={() => setShow(!show)}>{show ? "Hide key" : "Show key"}</button>}
                    <button class="link" onClick={clear}>{connection ? "Disconnect" : "Clear fields"}</button>
                </div>
                {!connection && generated && <label class="tick">
                    <input type="checkbox" checked={saved} disabled={busy} onChange={() => setSaved(!saved)} />
                    I saved this key separately
                </label>}
                {!connection && <p class="muted">Sync sends your WebDAV login and encrypted progress to your chosen folder. Keep the pairing key private.</p>}
                <p class={`sync-status note${error ? " bad" : busy ? "" : connection ? " good" : ""}`} role="status">
                    {busy ? "Checking for changes…" : error || (connection ? `Last synced ${stamp(connection.at)}` : "Sync is off.")}
                </p>
                {busy ? <button class="plain" onClick={pause}>Cancel sync</button> :
                    <button class="main" disabled={!connection && (!settings.folder || !settings.username || !settings.password ||
                        !settings.key || (generated && !saved))} onClick={() => void sync()}>Sync now</button>}
            </div>
        </details>
    );
}
