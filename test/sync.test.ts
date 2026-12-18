import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { emptyStudy, type Study } from "../src/core/rounds";
import { newPairingKey, syncProgress } from "../src/core/sync";
import type { Bank } from "../src/core/types";

const username = "sync user";
const password = "synthetic app password";
const servers: Server[] = [];
afterEach(async () => {
    for (const server of servers.splice(0)) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
});

/** Exercise real HTTP, including a deterministic collision between two in-flight PUT requests. */
async function webdav() {
    let version = 0;
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => { release = resolve; });
    const dav = {
        files: new Map<string, { bytes: Buffer; etag: string }>(), reads: 0, writes: 0, attempts: 0, collisions: 0,
        waiting: 0, requireRace: false, alwaysConflict: false, weak: false, tooBig: false, redirect: false, badAuth: 0,
    };
    const server = createServer(async (req, res) => {
        const finish = (code: number, bytes?: Buffer) => { res.writeHead(code); res.end(bytes); };
        if (req.headers.authorization !== "Basic " + btoa(username + ":" + password)) {
            dav.badAuth++;
            return finish(401);
        }
        if (dav.redirect) {
            res.setHeader("Location", "/redirected");
            return finish(307);
        }
        const path = req.url!;
        if (!/^\/study\/study-v1-[\w-]{43}\.bin$/.test(path)) return finish(400);
        if (req.method === "GET") {
            dav.reads++;
            const file = dav.files.get(path);
            if (!file) return finish(404);
            res.setHeader("ETag", dav.weak ? "W/" + file.etag : file.etag);
            if (dav.tooBig) res.setHeader("Content-Length", 9_000_000);
            return finish(200, file.bytes);
        }
        if (req.method !== "PUT") return finish(405);
        dav.attempts++;
        const bytes: Buffer[] = [];
        for await (const b of req) bytes.push(b);
        if (dav.requireRace) {
            if (++dav.waiting === 2) { dav.requireRace = false; release(); }
            await barrier;
        }
        const current = dav.files.get(path);
        if (dav.alwaysConflict || (current ? req.headers["if-match"] !== current.etag : req.headers["if-none-match"] !== "*")) {
            dav.collisions++;
            return finish(412);
        }
        dav.writes++;
        dav.files.set(path, { bytes: Buffer.concat(bytes), etag: '"' + ++version + '"' });
        return finish(current ? 204 : 201);
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const settings = { folder: `http://127.0.0.1:${port}/study/`, username, password, key: newPairingKey() };
    return { dav, settings };
}

const id = (value: string) => Buffer.from(value).toString("hex").padEnd(32, "0");
const history = (eventId: string, at: number): Study => ({
    results: [{ eventId: id(eventId), questionId: "check", topic: "private-lesson", at, right: true, sure: false, shown: ["idea"] }],
    exams: [{ eventId: id(eventId + "-exam"), id: "boss:one", at, answers: [{ id: "example", topic: "private-lesson", right: false }] }],
    shown: ["idea"],
});

describe("encrypted progress sync", () => {
    it("pairs by subject, filters extra fields and avoids redundant writes or silent creation", async () => {
        const { dav, settings } = await webdav();
        const first = history("one", 70);
        Object.assign(first.results[0], { prompt: "private text" });
        await expect(syncProgress(settings, "physics", first)).rejects.toThrow("No sync file");
        expect(dav.writes).toBe(0);
        await syncProgress(settings, "physics", first, { create: true });
        const second = await syncProgress(settings, "physics", emptyStudy());
        expect(second).toEqual(history("one", 70));
        expect(dav.writes).toBe(1);
        const [path, file] = [...dav.files][0];
        for (const privateData of ["private-lesson", "private text", "physics", password, settings.key]) {
            expect(path).not.toContain(privateData);
            expect(file.bytes.toString()).not.toContain(privateData);
        }
        await expect(syncProgress(settings, "statistics", second)).rejects.toThrow("No sync file");
        await syncProgress(settings, "statistics", second, { create: true });
        expect(dav.files.size).toBe(2);
        expect([...dav.files.values()][1].bytes).not.toEqual(file.bytes);
        [...dav.files.values()][1].bytes = file.bytes;
        await expect(syncProgress(settings, "statistics", second)).rejects.toThrow("pairing key");
    });

    it("syncs approved coaching evidence independently, dropping drafts and provider fields", async () => {
        const { dav, settings } = await webdav();
        const topic = { unit: "unit", topic: "topic", at: 300 };
        const first: Study = { ...emptyStudy(), signals: [{ ...topic, eventId: id("teach"), kind: "teach", mode: "ai", rating: "retry" }] };
        Object.assign(first.signals![0], { key: "private key", transcript: "private words" });
        const second: Study = { ...emptyStudy(), signals: [{ ...topic, eventId: id("case"), kind: "case", caseId: "cs1", right: true, reason: "guess" }] };
        await syncProgress(settings, "physics", first, { create: true });
        const merged = await syncProgress(settings, "physics", second);
        expect(merged.signals).toHaveLength(2);
        expect(merged.results).toHaveLength(0);
        expect(JSON.stringify(merged)).not.toContain("private");
        expect(await syncProgress(settings, "physics", first)).toEqual(merged);
        expect(dav.writes).toBe(2);
    });

    it("merges both writers after a collision, including independent simultaneous events", async () => {
        const { dav, settings } = await webdav();
        await syncProgress(settings, "physics", history("start", 1), { create: true });
        dav.requireRace = true;
        const results = await Promise.all(["a", "b"].map((device) => syncProgress(settings, "physics", history(device, 2))));
        expect(dav.collisions).toBe(1);
        const settled = await Promise.all(results.map((local) => syncProgress(settings, "physics", local)));
        expect(settled[0]).toEqual(settled[1]);
        expect(settled[0].results.map((r) => r.eventId)).toEqual(["start", "a", "b"].map(id));
        expect(settled[0].exams).toHaveLength(3);
        expect(settled[0].shown).toHaveLength(3);
        expect(dav.writes).toBe(3);
    });

    it("leaves valid files intact after bad keys, corrupted bytes, access failures or weak ETags", async () => {
        const { dav, settings } = await webdav();
        const local = history("one", 1);
        await syncProgress(settings, "physics", local, { create: true });
        const other = history("two", 2);
        await expect(syncProgress({ ...settings, key: newPairingKey() }, "physics", other, { create: true })).rejects.toThrow("pairing key");
        await expect(syncProgress({ ...settings, password: "bad" }, "physics", other)).rejects.toThrow("account");
        expect(dav.badAuth).toBe(1);
        dav.weak = true;
        await expect(syncProgress(settings, "physics", other)).rejects.toThrow("strong ETag");
        dav.weak = false;
        dav.tooBig = true;
        await expect(syncProgress(settings, "physics", other)).rejects.toThrow("8 MB");
        dav.tooBig = false;
        const record = [...dav.files.values()][0];
        record.bytes[12] ^= 1;
        await expect(syncProgress(settings, "physics", other)).rejects.toThrow("pairing key");
        expect(dav.attempts).toBe(1);
        expect(other).toEqual(history("two", 2));
    });

    it("rejects unsafe endpoints and malformed credentials and does not follow redirects", async () => {
        const { dav, settings } = await webdav();
        for (const folder of ["https://a:b@host/file", "http://untrusted.example", settings.folder + "?key=secret", "file:/x"]) {
            await expect(syncProgress({ ...settings, folder }, "physics", emptyStudy())).rejects.toThrow("HTTPS");
        }
        await expect(syncProgress({ ...settings, key: "weak" }, "physics", emptyStudy())).rejects.toThrow("pairing key");
        await expect(syncProgress({ ...settings, password: settings.key }, "physics", emptyStudy())).rejects.toThrow("separate");
        await expect(syncProgress(settings, "physics", emptyStudy(), { signal: AbortSignal.abort() })).rejects.toThrow("stopped");
        dav.redirect = true;
        await expect(syncProgress(settings, "physics", emptyStudy())).rejects.toThrow("Cannot reach WebDAV");
        expect(dav.reads).toBe(0);
        expect(dav.writes).toBe(0);
    });

    it("limits competing write retries and preserves the previous snapshot", async () => {
        const { dav, settings } = await webdav();
        await syncProgress(settings, "physics", history("one", 1), { create: true });
        dav.alwaysConflict = true;
        await expect(syncProgress(settings, "physics", history("two", 2))).rejects.toThrow("Another device");
        expect(dav.collisions).toBe(3);
        expect(await syncProgress(settings, "physics", emptyStudy())).toEqual(history("one", 1));
    });

    it("resolves older records against the same personal bank and isolates unrelated bank identities", async () => {
        const { dav, settings } = await webdav();
        const bank: Bank = { name: "personal", sections: [{ name: "one", weight: 1 }], questions: [
            { id: "check", topic: "private-lesson", unit: "A", section: "one", text: "Which?", options: ["A", "B"], answer: 0, explanation: "A." },
        ] };
        await expect(syncProgress(settings, "personal", emptyStudy())).rejects.toThrow("question bank");
        await syncProgress(settings, "personal", history("one", 1), { create: true, bank });
        const synced = await syncProgress(settings, "personal", emptyStudy(), { bank });
        expect(synced.results[0].unit).toBe("A");
        const different = { ...bank, questions: [{ ...bank.questions[0], id: "different" }] };
        await expect(syncProgress(settings, "personal", emptyStudy(), { bank: different })).rejects.toThrow("No sync file");
        expect(dav.writes).toBe(1);
    });
});
