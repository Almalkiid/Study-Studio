import { createStore, get, set } from "idb-keyval";

import { withFullNames } from "./core/hock";
import { readPackFile, type Pack } from "./core/pack";
import { validateStudy } from "./core/progress-file";
import { emptyStudy, type Study } from "./core/rounds";
import { isBank, readBackup } from "./core/session";
import type { Bank } from "./core/types";
import type { BookId, BuiltIn } from "./subjects/course";

/** A small key-value store; the app's own and the old shared one both fit it. */
export interface Kv {
    get<T>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<void>;
}

const ownStore = createStore("study-studio", "kv");
const own: Kv = {
    get: <T,>(key: string) => get<T>(key, ownStore),
    set: (key, value) => set(key, value, ownStore),
};
/** The shared default store Test Prep Studio owns; only ever read. */
const legacy: Kv = { get: <T,>(key: string) => get<T>(key), set: () => Promise.reject(new Error("read only")) };

/** Reads own store first; an old record in the legacy store is copied across once, then left alone. */
export async function loadFrom(
    ownKv: Kv, legacyKv: Kv,
): Promise<{ bank: Bank | null; study: Study; pack: Pack | null }> {
    const pack = await ownKv.get<Pack>("pack");
    let [bank, study] = await Promise.all([ownKv.get<Bank>("bank"), ownKv.get<Study>("study")]);
    if (study === undefined) {
        const old = await legacyKv.get<Study>("study");
        if (old !== undefined) {
            study = old;
            // A failed copy must not lose the record just read; it is copied again next load
            await ownKv.set("study", old).catch(() => undefined);
        }
    }
    if (bank === undefined) {
        const old = await legacyKv.get<Bank>("bank");
        if (old !== undefined && isBank(old)) {
            bank = withFullNames(old);
            await ownKv.set("bank", bank).catch(() => undefined);
        }
    }
    return { bank: isBank(bank) ? withFullNames(bank) : null, study: study ?? emptyStudy(), pack: pack ?? null };
}

/** The result of load(); readFailed means nothing could be read and nothing will be saved this session. */
export type Loaded = { bank: Bank | null; study: Study; pack: Pack | null; readFailed: boolean };

/** Load and save functions over one pair of stores. After a failed read they save nothing, so an unread record is never overwritten. */
export function makeStorage(ownKv: Kv, legacyKv: Kv) {
    let writable = true;
    let pendingStudy = Promise.resolve();
    return {
        /** The question bank, the study record and the card pack, kept in this browser. */
        async load(): Promise<Loaded> {
            try {
                const loaded = await loadFrom(ownKv, legacyKv);
                if (!validateStudy(loaded.study)) throw new Error("Invalid stored progress");
                if (loaded.pack && "problem" in readPackFile(JSON.stringify(loaded.pack))) loaded.pack = null;
                return { ...loaded, readFailed: false };
            } catch {
                // Private windows and full storage still open the app; nothing is kept
                writable = false;
                return { bank: null, study: emptyStudy(), pack: null, readFailed: true };
            }
        },
        /** Write full progress snapshots in order. A failure rejects its caller but leaves the queue open for retries. */
        saveStudy(study: Study): Promise<void> {
            const write = pendingStudy.then(() => {
                if (!writable) throw new Error("saving is off");
                return ownKv.set("study", study);
            });
            pendingStudy = write.catch(() => undefined);
            return write;
        },
        /** Report when a pack can only be used in memory. */
        savePack: (pack: Pack): Promise<void> => writable ? ownKv.set("pack", pack) : Promise.reject(new Error("saving is off")),
        /** Reads a Test Prep Studio question file and keeps its bank. null when the file is not one. */
        async openQuestionFile(text: string, onTemporary?: () => void): Promise<Bank | null> {
            const backup = readBackup(text);
            if (backup === null) return null;
            const bank = withFullNames(backup.bank);
            if (writable) await ownKv.set("bank", bank).catch(() => onTemporary?.());
            else onTemporary?.();
            return bank;
        },
    };
}

export const { load, saveStudy, savePack, openQuestionFile } = makeStorage(own, legacy);

/** Each built-in and book course has its own progress. Only the original import slot can see legacy data. */
export function courseStorage(subject: BuiltIn | BookId, kv: Kv = own) {
    const scoped: Kv = {
        get: <T,>(key: string) => kv.get<T>(`${subject}:${key}`),
        set: (key, value) => kv.set(`${subject}:${key}`, value),
    };
    return makeStorage(scoped, { get: async () => undefined, set: legacy.set });
}
