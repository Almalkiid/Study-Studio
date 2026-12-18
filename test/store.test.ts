import { describe, expect, it } from "vitest";

import { withFullNames } from "../src/core/hock";
import type { Pack } from "../src/core/pack";
import { emptyStudy, type Study } from "../src/core/rounds";
import { courseStorage, loadFrom, makeStorage, type Kv } from "../src/store";
import type { Bank } from "../src/core/types";

const mem = (init: Record<string, unknown> = {}) => {
    const m = new Map<string, unknown>(Object.entries(init));
    const writes: string[] = [];
    const kv: Kv = {
        get: async <T,>(k: string) => m.get(k) as T | undefined,
        set: async (k, v) => { writes.push(k); m.set(k, v); },
    };
    return { kv, m, writes };
};

const study = (n: number) => ({ ...emptyStudy(), marker: n }) as unknown as Study;
const q = { id: "q1", section: "Supervision", topic: "t", unit: "u", text: "?", options: ["a", "b", "c", "d"], answer: 0, explanation: "e" };
const bank = { name: "CIA Part 2", sections: [{ name: "Supervision" }], questions: [q] } as unknown as Bank;
const otherBank = { name: "Other", sections: [], questions: [] } as unknown as Bank;

describe("loading Study Studio's data", () => {
    it("copies the legacy study and bank into its own store on first load, and never writes the legacy store", async () => {
        const own = mem();
        const legacy = mem({ study: study(1), bank });
        const result = await loadFrom(own.kv, legacy.kv);
        expect(result.study).toEqual(study(1));
        expect(result.bank).toEqual(withFullNames(bank));
        expect(own.m.get("study")).toEqual(study(1));
        expect(own.m.get("bank")).toEqual(withFullNames(bank));
        expect(legacy.writes).toEqual([]);
    });

    it("ignores a broken saved bank without discarding its study history or overwriting anything", async () => {
        const db = mem({ bank: { ...bank, sections: [null] }, study: study(1) });
        const loaded = await makeStorage(db.kv, mem().kv).load();
        expect(loaded).toMatchObject({ bank: null, study: study(1), readFailed: false });
        expect(db.writes).toEqual([]);
    });

    it("refuses malformed question files and reports when a valid bank is only in memory", async () => {
        const db = mem();
        const storage = makeStorage(db.kv, mem().kv);
        const file = (data: unknown) => JSON.stringify({ app: "test-prep-studio", version: 1, bank: data,
            progress: { attempts: [], settings: { setSize: 10 } } });
        for (const invalid of [{ sections: [null] }, { questions: [{ ...q, options: "ABC" }] },
            { questions: [{ ...q, unit: undefined }] }, { questions: [{ ...q, answer: -1 }] }]) {
            expect(await storage.openQuestionFile(file({ ...bank, ...invalid }))).toBeNull();
        }
        expect(db.writes).toEqual([]);
        db.kv.set = async () => { throw new Error("storage full"); };
        let temporary = false;
        expect(await storage.openQuestionFile(file(bank), () => { temporary = true; })).toEqual(withFullNames(bank));
        expect(temporary).toBe(true);
    });

    it("prefers its own store once it has a record", async () => {
        const own = mem({ study: study(2) });
        const legacy = mem({ study: study(1) });
        expect((await loadFrom(own.kv, legacy.kv)).study).toEqual(study(2));
    });

    it("starts empty when neither store has anything", async () => {
        expect(await loadFrom(mem().kv, mem().kv)).toEqual({ bank: null, study: emptyStudy(), pack: null });
    });

    it("returns the imported pack from its own store", async () => {
        const pack = { subject: "CIA Part 2", topics: [] } as Pack;
        expect((await loadFrom(mem({ pack }).kv, mem().kv)).pack).toEqual(pack);
    });

    it("prefers its own bank over a different legacy bank", async () => {
        const own = mem({ bank: otherBank });
        const legacy = mem({ bank });
        expect((await loadFrom(own.kv, legacy.kv)).bank).toEqual(otherBank);
    });

    it("still returns the legacy study when copying it across fails", async () => {
        const own = mem();
        own.kv.set = async () => { throw new Error("full"); };
        const legacy = mem({ study: study(1), bank });
        const result = await loadFrom(own.kv, legacy.kv);
        expect(result.study).toEqual(study(1));
        expect(result.bank).toEqual(withFullNames(bank));
    });
});

describe("saving progress", () => {
    it("reports readFailed and writes nothing when the saved progress could not be read", async () => {
        const own = mem();
        const legacy = mem({ study: study(1) });
        legacy.kv.get = async () => { throw new Error("blocked"); };
        const storage = makeStorage(own.kv, legacy.kv);
        const result = await storage.load();
        expect(result).toEqual({ bank: null, study: emptyStudy(), pack: null, readFailed: true });
        await expect(storage.saveStudy(study(2))).rejects.toThrow("saving is off");
        await expect(storage.savePack({ subject: "x", topics: [] } as Pack)).rejects.toThrow();
        const file = JSON.stringify({ app: "test-prep-studio", version: 1, bank, progress: { attempts: [], settings: { setSize: 10 } } });
        expect(await storage.openQuestionFile(file)).not.toBeNull();
        expect(own.writes).toEqual([]);
        expect(legacy.writes).toEqual([]);
    });

    it("keeps saving enabled after a normal load", async () => {
        const own = mem();
        const storage = makeStorage(own.kv, mem().kv);
        expect((await storage.load()).readFailed).toBe(false);
        await storage.saveStudy(study(3));
        expect(own.writes).toEqual(["study"]);
    });

    it("reports the original write failure and lets the caller retry the latest progress", async () => {
        const own = mem({ study: study(1) });
        const storage = makeStorage(own.kv, mem().kv);
        const save = own.kv.set;
        const error = new Error("storage full");
        own.kv.set = async () => { throw error; };
        await expect(storage.saveStudy(study(2))).rejects.toBe(error);
        expect(own.m.get("study")).toEqual(study(1));

        own.kv.set = save;
        await storage.saveStudy(study(2));
        expect((await storage.load()).study).toEqual(study(2));
    });

    it("prevents a slow older snapshot from overwriting a newer one", async () => {
        const own = mem();
        const storage = makeStorage(own.kv, mem().kv);
        const save = own.kv.set;
        const first = study(1);
        const last = study(2);
        let resume!: () => void;
        const delay = new Promise<void>((resolve) => { resume = resolve; });
        const started: unknown[] = [];
        own.kv.set = async (key, value) => {
            started.push(value);
            if (value === first) await delay;
            await save(key, value);
        };

        const a = storage.saveStudy(first);
        const b = storage.saveStudy(last);
        await Promise.resolve();
        expect(started).toEqual([first]);
        resume();
        await Promise.all([a, b]);
        expect(started).toEqual([first, last]);
        expect(own.m.get("study")).toEqual(last);
    });

    it("runs an already queued write even if the previous one fails", async () => {
        const own = mem();
        const storage = makeStorage(own.kv, mem().kv);
        const save = own.kv.set;
        const first = study(1);
        own.kv.set = async (key, value) => {
            if (value === first) throw new Error("first save failed");
            await save(key, value);
        };
        const a = storage.saveStudy(first);
        const b = storage.saveStudy(study(2));
        await expect(a).rejects.toThrow("first save failed");
        await b;
        expect(own.m.get("study")).toEqual(study(2));
    });
});

describe("course isolation", () => {
    it("quarantines corrupt local progress without overwriting it or blocking other subjects", async () => {
        const broken = { results: null, shown: [] };
        const db = mem({ "physics:study": broken, "statistics:study": study(5) });
        const physics = courseStorage("physics", db.kv);
        expect((await physics.load()).readFailed).toBe(true);
        await expect(physics.saveStudy(emptyStudy())).rejects.toThrow();
        expect(db.m.get("physics:study")).toBe(broken);
        expect((await courseStorage("statistics", db.kv).load()).study).toEqual(study(5));
    });

    it("safely ignores malformed local cards while keeping readable progress", async () => {
        const db = mem({ pack: { subject: "Old", topics: [null] }, bank, study: study(1) });
        const loaded = await makeStorage(db.kv, mem().kv).load();
        expect(loaded).toMatchObject({ pack: null, study: study(1), readFailed: false });
        expect(db.writes).toEqual([]);
    });

    it("keeps both built-in subjects separate from imported progress, bank and pack", async () => {
        const db = mem({ study: study(1), bank, pack: { subject: "Personal" } });
        const stats = courseStorage("statistics", db.kv);
        const physics = courseStorage("physics", db.kv);
        expect(await stats.load()).toEqual({ study: emptyStudy(), bank: null, pack: null, readFailed: false });
        await stats.saveStudy(study(2));
        await physics.saveStudy(study(3));
        expect((await courseStorage("statistics", db.kv).load()).study).toEqual(study(2));
        expect((await courseStorage("physics", db.kv).load()).study).toEqual(study(3));
        expect(db.m.get("study")).toEqual(study(1));
        expect(db.writes).toEqual(["statistics:study", "physics:study"]);
    });
});
