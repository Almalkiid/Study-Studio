import { createStore, get, set } from "idb-keyval";

import { withFullNames } from "./core/hock";
import type { Pack } from "./core/pack";
import { emptyStudy, type Study } from "./core/rounds";
import { readBackup } from "./core/session";
import type { Bank } from "./core/types";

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
        if (old !== undefined) {
            bank = withFullNames(old);
            await ownKv.set("bank", bank).catch(() => undefined);
        }
    }
    return { bank: bank === undefined ? null : withFullNames(bank), study: study ?? emptyStudy(), pack: pack ?? null };
}

/** The question bank, the study record and the card pack, kept in this browser. */
export async function load(): Promise<{ bank: Bank | null; study: Study; pack: Pack | null }> {
    try {
        return await loadFrom(own, legacy);
    } catch {
        // Private windows and full storage still open the app; nothing is kept
        return { bank: null, study: emptyStudy(), pack: null };
    }
}

export const saveStudy = (study: Study) => own.set("study", study).catch(() => undefined);

export const savePack = (pack: Pack) => own.set("pack", pack);

/** Reads a Test Prep Studio question file and keeps its bank. null when the file is not one. */
export async function openQuestionFile(text: string): Promise<Bank | null> {
    const backup = readBackup(text);
    if (backup === null) return null;
    const bank = withFullNames(backup.bank);
    await own.set("bank", bank).catch(() => undefined);
    return bank;
}
