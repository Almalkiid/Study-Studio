import { get, set } from "idb-keyval";

import { withFullNames } from "./core/hock";
import { emptyStudy, type Study } from "./core/rounds";
import { readBackup } from "./core/session";
import type { Bank } from "./core/types";

/** The question bank and the study record, kept in this browser. */
export async function load(): Promise<{ bank: Bank | null; study: Study }> {
    try {
        const [bank, study] = await Promise.all([get<Bank>("bank"), get<Study>("study")]);
        return { bank: bank === undefined ? null : withFullNames(bank), study: study ?? emptyStudy() };
    } catch {
        // Private windows and full storage still open the app; nothing is kept
        return { bank: null, study: emptyStudy() };
    }
}

export const saveStudy = (study: Study) => set("study", study).catch(() => undefined);

/** Reads a Test Prep Studio question file and keeps its bank. null when the file is not one. */
export async function openQuestionFile(text: string): Promise<Bank | null> {
    const backup = readBackup(text);
    if (backup === null) return null;
    const bank = withFullNames(backup.bank);
    await set("bank", bank).catch(() => undefined);
    return bank;
}
