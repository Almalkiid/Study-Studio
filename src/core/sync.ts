import { parseSignals } from "./signals";
import { mergeStudy, progressFile, readProgressFile } from "./progress-file";
import { resolveUnits, type Study } from "./rounds";
import type { Bank } from "./types";

/** Tab-local settings. Nothing from this type belongs in a backup or IndexedDB. */
export interface SyncSettings {
    folder: string;
    username: string;
    password: string;
    key: string;
}

interface Options {
    bank?: Bank | null;
    signal?: AbortSignal;
    /** Creation requires an explicit first-device action. Never recreate a missing file silently. */
    create?: boolean;
}

const utf8 = new TextEncoder();
const limit = 8 * 1024 * 1024;
const tooLarge = "This progress file exceeds the 8 MB sync limit. Keep a local backup.";
const invalid = "Cannot open this sync file. Check the pairing key and the subject.";
const conflict = "Another device is updating this subject. Wait a moment and sync again.";
const asBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const base64Url = (bytes: Uint8Array) => asBase64(bytes).replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_");

/** Use random 256-bit keys. The WebDAV password authenticates requests and never derives the key. */
export const newPairingKey = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

async function prepare(settings: SyncSettings, subject: string, bank?: Bank | null) {
    const { folder, username, password, key } = settings;
    const badUrl = "Use the HTTPS address of an existing WebDAV folder without credentials, a query or a fragment.";
    let url: URL;
    try { url = new URL(folder); } catch { throw new Error(badUrl); }
    const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((!local && url.protocol !== "https:") || url.username || url.password || /[?#]/.test(folder)) throw new Error(badUrl);
    if (!globalThis.crypto?.subtle) throw new Error("Open Study Studio over HTTPS to use encrypted sync.");
    if (!username.trim() || username.includes(":") || !password || password === key) {
        throw new Error("Enter your WebDAV username and a separate app password.");
    }
    const badKey = "Create a pairing key on the first device or paste its complete key here.";
    if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error(badKey);
    const bytes = Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/") + "="), (s) => s.charCodeAt(0));
    if (base64Url(bytes) !== key) throw new Error(badKey);
    if (subject === "personal" && !bank) throw new Error("Open the same question bank on both devices before pairing.");
    const identity = subject === "personal" && bank
        ? [subject, bank.name, bank.questions.map((q) => JSON.stringify([q.id, q.unit, q.topic])).sort()]
        : [subject];
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(JSON.stringify(identity))));
    const file = "study-v1-" + base64Url(digest) + ".bin";
    url.pathname = url.pathname.replace(/\/*$/, "/") + file;
    const cipher = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
    return {
        url, cipher, additionalData: utf8.encode(file),
        authorization: "Basic " + asBase64(utf8.encode(username + ":" + password)),
    };
}

type Connection = Awaited<ReturnType<typeof prepare>>;

/** Project only event records. Extra fields from a user-imported JSON backup stay on the device. */
function events({ results, exams, shown, signals }: Study): Study {
    const coaching = signals === undefined ? [] : parseSignals(signals);
    if (!coaching) throw new Error("Check your local coaching history before syncing.");
    return {
        ...(coaching.length && { signals: coaching }),
        results: results.map(({ eventId, topic, unit, questionId, at, right, sure, shown }) =>
            ({ eventId, topic, unit, questionId, at, right, sure, shown })),
        exams: (exams ?? []).map(({ eventId, id, at, answers }) =>
            ({ eventId, id, at, answers: answers.map(({ id, topic, unit, right }) => ({ id, topic, unit, right })) })),
        shown,
    };
}

export function sameProgress(a: Study, b: Study) {
    return JSON.stringify(events(a)) === JSON.stringify(events(b));
}

// Binary v1 format: 12-byte nonce followed by AES-GCM ciphertext and a 128-bit authentication tag.
// Binding the course-specific filename prevents accepting one subject's encrypted file for another.
async function seal({ cipher, additionalData }: Connection, subject: string, study: Study) {
    const data = utf8.encode(progressFile(events(study), Date.now(), subject));
    if (data.length + 28 > limit) throw new Error(tooLarge);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, cipher, data);
    const bytes = new Uint8Array(12 + ciphertext.byteLength);
    bytes.set(iv);
    bytes.set(new Uint8Array(ciphertext), 12);
    return bytes;
}

async function unseal({ cipher, additionalData }: Connection, subject: string, bytes: Uint8Array<ArrayBuffer>) {
    try {
        const clear = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData }, cipher, bytes.subarray(12),
        );
        const study = readProgressFile(new TextDecoder().decode(clear), subject);
        if (study) return events(study);
    } catch {
        // Don't expose the server response, URL, credentials or crypto errors to the UI.
    }
    throw new Error(invalid);
}

/** Bound decompressed bytes even on chunked responses with no Content-Length. */
async function readBytes(response: Response) {
    if (Number(response.headers.get("Content-Length")) > limit) throw new Error(tooLarge);
    const reader = response.body?.getReader();
    if (!reader) throw new Error(invalid);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) throw new Error(tooLarge);
        chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
}

async function request(connection: Connection, signal: AbortSignal, put?: { body: Uint8Array<ArrayBuffer>; etag?: string }) {
    const headers = new Headers({ Authorization: connection.authorization });
    if (put) {
        headers.set("Content-Type", "application/octet-stream");
        if (put.etag) headers.set("If-Match", put.etag);
        else headers.set("If-None-Match", "*");
    }
    let response: Response;
    try {
        response = await fetch(connection.url, {
            method: put ? "PUT" : "GET", body: put?.body, headers, signal,
            cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        });
    } catch {
        throw new Error("Cannot reach WebDAV. Check the folder address, network and browser access (CORS).");
    }
    if (response.status === 401 || response.status === 403) throw new Error("Check the WebDAV account, app password and folder permissions.");
    if (put ? [200, 201, 204, 412].includes(response.status) : [200, 404].includes(response.status)) return response;
    throw new Error(`WebDAV returned HTTP ${response.status}. Check the folder and try again.`);
}

/** Read, merge, conditionally write and read back. A concurrent writer forces a fresh merge.
 * Never PUT after an authentication, decryption, validation or ETag error. */
export async function syncProgress(settings: SyncSettings, subject: string, study: Study, options: Options = {}): Promise<Study> {
    const connection = await prepare(settings, subject, options.bank);
    const scoped = (s: Study) => subject === "personal" && options.bank ? resolveUnits(s, options.bank) : s;
    let pending = scoped(events(study));
    if (!readProgressFile(progressFile(pending, Date.now(), subject), subject)) throw new Error("Check your local progress before syncing.");
    const controller = new AbortController();
    const stop = () => controller.abort();
    if (options.signal?.aborted) stop();
    options.signal?.addEventListener("abort", stop);
    const timeout = setTimeout(stop, 30_000);
    let canCreate = options.create;
    try {
        for (let attempt = 0; attempt <= 3; attempt++) {
            const get = await request(connection, controller.signal);
            let etag: string | undefined;
            if (get.status === 404) {
                if (!canCreate) throw new Error("No sync file here. Check the folder and subject, or sync on the first device first.");
            } else {
                canCreate = false;
                etag = get.headers.get("ETag") ?? "";
                if (!/^"[^"\s]+"$/.test(etag)) throw new Error("This server must expose a strong ETag for safe sync. Check CORS settings.");
                const remote = scoped(await unseal(connection, subject, await readBytes(get)));
                pending = mergeStudy(pending, remote);
                if (sameProgress(pending, remote)) return pending;
            }
            if (attempt === 3) break;
            const body = await seal(connection, subject, pending);
            const put = await request(connection, controller.signal, { body, etag });
            if (put.status !== 412) canCreate = false;
            // Fetch the latest bytes even after a 2xx to verify the write and catch races.
        }
        throw new Error(conflict);
    } catch (error) {
        if (controller.signal.aborted) throw new Error(options.signal?.aborted ? "Sync stopped." : "Sync timed out. Try again.");
        throw error;
    } finally {
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", stop);
        stop();
    }
}
