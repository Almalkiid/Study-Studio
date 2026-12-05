import { describe, expect, it } from "vitest";

import { withFullNames } from "../src/core/hock";
import type { Pack } from "../src/core/pack";
import { emptyStudy, type Study } from "../src/core/rounds";
import { loadFrom, makeStorage, type Kv } from "../src/store";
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

describe("saving after a failed read", () => {
    it("reports readFailed and writes nothing when the saved progress could not be read", async () => {
        const own = mem();
        const legacy = mem({ study: study(1) });
        legacy.kv.get = async () => { throw new Error("blocked"); };
        const storage = makeStorage(own.kv, legacy.kv);
        const result = await storage.load();
        expect(result).toEqual({ bank: null, study: emptyStudy(), pack: null, readFailed: true });
        await storage.saveStudy(study(2));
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
});
