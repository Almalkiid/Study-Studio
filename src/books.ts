import { draftBook, type BookDraft, type BookPage } from "./core/book";

export const pdfFile = (name: string) => /\.pdf$/i.test(name);
export const maxRange = (pdf: boolean) => pdf ? 100 : 2000;
const MAX_TEXT = 600_000;

/** Load PDF.js and the bundled worker only on a PDF import. Read text, never render document actions. */
async function readPdf(data: ArrayBuffer, from: number, to: number, signal: AbortSignal, report: (s: string) => void) {
    const [pdf, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
    signal.throwIfAborted();
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const task = pdf.getDocument({ data, disableFontFace: true, enableXfa: false, useWorkerFetch: false });
    const cancel = () => { void task.destroy().catch(() => undefined); };
    signal.addEventListener("abort", cancel, { once: true });
    try {
        const doc = await task.promise;
        if (from > doc.numPages) throw new RangeError("This PDF has " + doc.numPages + " pages. Choose an earlier start.");
        const end = Math.min(doc.numPages, to);
        const pages: BookPage[] = [];
        let size = 0;
        for (let n = from; n <= end; n++) {
            signal.throwIfAborted();
            report("Reading page " + n + " of " + end + "…");
            const page = await doc.getPage(n);
            const result = await page.getTextContent();
            const text = result.items.map((item) => "str" in item ? item.str : "").join(" ").trim();
            size += text.length;
            page.cleanup();
            if (size > MAX_TEXT) throw new RangeError("Too much text. Choose a shorter page range.");
            if (text) pages.push({ page: n, text });
        }
        if (!pages.length) throw new RangeError("No readable text found. Scanned PDFs need text recognition first.");
        return { pages, total: doc.numPages, end, empty: end - from + 1 - pages.length };
    } catch (e) {
        if (e instanceof RangeError || signal.aborted) throw e;
        throw new Error("Could not read the PDF. Use an unlocked PDF with selectable text.");
    } finally {
        signal.removeEventListener("abort", cancel);
        if (!signal.aborted) await task.destroy();
    }
}

function readText(data: ArrayBuffer, from: number, to: number) {
    let text: string;
    try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
        throw new Error("Save the book as UTF-8 text or Markdown and try again.");
    }
    if (text.includes("\0") || text.startsWith("%PDF-")) throw new Error("This file does not look like plain text.");
    const lines = text.split(/\r\n?|\n/u);
    if (from > lines.length) throw new Error("This file has " + lines.length + " lines. Choose an earlier start.");
    const end = Math.min(lines.length, to);
    const section = lines.slice(from - 1, end).join("\n");
    if (section.length > MAX_TEXT) throw new Error("Too much text. Choose a shorter range or split the file.");
    return { pages: [{ text: section, firstLine: from }], total: lines.length, end, empty: 0 };
}

/** A long chapter can produce hundreds of lessons. Stop processing as soon as the reader cancels. */
async function generate(signal: AbortSignal, ...args: Parameters<typeof draftBook>): Promise<BookDraft> {
    if (typeof Worker === "undefined") return draftBook(...args);
    const worker = new Worker(new URL("./core/book-worker.ts", import.meta.url), { type: "module" });
    let rejectWork: (reason: unknown) => void;
    const cancel = () => rejectWork(signal.reason);
    try {
        return await new Promise<BookDraft>((resolve, reject) => {
            rejectWork = reject;
            signal.addEventListener("abort", cancel, { once: true });
            worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.draft);
            worker.onmessageerror = worker.onerror = () => reject(new Error("Could not prepare lessons. Try a shorter range."));
            worker.postMessage(args);
        });
    } finally {
        signal.removeEventListener("abort", cancel);
        worker.terminate();
    }
}

export async function previewBook(file: File, from: number, to: number, signal: AbortSignal, report: (s: string) => void) {
    const pdf = pdfFile(file.name);
    if (!pdf && !/\.(txt|md|markdown)$/i.test(file.name)) throw new Error("Choose a PDF, Markdown or text file.");
    const mb = pdf ? 64 : 8;
    if (!file.size || file.size > mb * 1024 * 1024) throw new Error("Choose a nonempty file up to " + mb + " MB.");
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to < from || to - from >= maxRange(pdf)) {
        throw new Error("Choose a range of up to " + maxRange(pdf) + (pdf ? " pages" : " lines") + ", starting at 1 or later.");
    }
    signal.throwIfAborted();
    const data = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", data);
    const fingerprint = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
    signal.throwIfAborted();
    const { pages, total, end, empty } = pdf ? await readPdf(data, from, to, signal, report) : readText(data, from, to);
    signal.throwIfAborted();
    report("Preparing lessons…");
    const draft = await generate(signal, file.name, fingerprint, pages);
    return { draft, from, end, total, empty };
}
