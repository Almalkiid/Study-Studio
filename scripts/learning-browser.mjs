// Full production build, synthetic content only. No real service credentials or external requests.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const file = (obj) => ({ name: "demo.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(obj)) });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name) => button(page, name).click();
async function download(page, name) {
    const ready = page.waitForEvent("download");
    await click(page, name);
    return readFile(await (await ready).path(), "utf8");
}
async function capture(page, name) {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
}

async function tutorAndExports(page) {
    let calls = 0;
    await page.route("https://generativelanguage.googleapis.com/**", async (route) => {
        const body = route.request().postDataJSON();
        assert.equal(body.store, false);
        const data = JSON.parse(body.input);
        assert.equal(data.unsure, 1);
        calls++;
        const text = JSON.stringify({ evidence: data.explanation.slice(0, 100), explanation: "Synthetic tutor reply.",
            practice: "How would changing one value affect the result?" });
        const json = { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text }] }] };
        await route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
    });
    await page.locator(".statistics").click();
    await page.locator(".studio-bridge > summary").click();
    const note = await download(page, "Save Markdown");
    assert(note.startsWith("#flashcards"));
    assert.equal(note.split("::").length - 1, 24);
    await click(page, "Test questions");
    const backup = JSON.parse(await download(page, "Save question file"));
    assert.equal(backup.bank.questions.length, 30);
    const q = backup.bank.questions[0];
    backup.progress.attempts.push({ id: q.id, chosen: q.answer, sure: false, right: true, at: Date.now() });
    await page.locator("#prep-results").setInputFiles(file(backup));
    await click(page, "Use in learning plan");
    assert(await button(page, "Use in learning plan").isDisabled());
    const comment = "<!--SR:!fsrs,2025-03-10T00:00:00.000Z,2,2.1,5.5,3,4,1,0,2025-03-08T00:00:00.000Z-->";
    const reviewed = note.replace(/^(Recall · .*)$/m, "$1 " + comment);
    await page.locator("#flash-results").setInputFiles({ name: "practice.md", mimeType: "text/markdown", buffer: Buffer.from(reviewed) });
    await button(page, "Use in learning plan").click();
    await page.getByText("Saved studio results (2)").waitFor();
    await page.locator("#prep-results").setInputFiles(file(backup));
    await page.getByText(/Lowest first-try accuracy/).waitFor();
    assert(await button(page, "Use in learning plan").isDisabled());
    await page.locator(".exchange-results .plain").click();
    await page.locator(".choice").first().click();
    await click(page, "Next card");
    const lab = page.locator(".lesson-lab-toggle").first();
    await lab.click();
    const slider = page.getByRole("slider", { name: "Longest wait" });
    for (let i = 0; i < 10; i++) await slider.press("ArrowRight");
    await page.locator(".sim-hit").waitFor();
    await capture(page, "inline-lab");
    await click(page, "Reset simulation");
    assert.equal(await slider.inputValue(), "8");
    await lab.click();
    for (let i = 0; i < 2; i++) {
        await button(page, "Got it").last().click();
        await button(page, "Next card").last().click();
    }
    await page.locator(".slide").last().locator(".choice").first().click();
    await click(page, "Question time");
    await page.locator(".option").first().click();
    await click(page, "Unsure");
    await click(page, "Check");
    await page.locator(".tutor > summary").click();
    if (await button(page, "Gemini API").count()) await click(page, "Gemini API");
    await page.locator(".tutor-preview").waitFor();
    assert.equal(calls, 0);
    const field = page.getByLabel("Personal Gemini API key");
    await field.fill("synthetic");
    await click(page, "Send to Google Gemini");
    await page.locator(".tutor-reply").waitFor();
    assert.equal(calls, 1);
    assert.equal(await field.inputValue(), "");
    await capture(page, "tutor-reply");
    await click(page, "Back to the map");
    await click(page, "Concepts");
    await click(page, "Needs review · 1");
    await page.locator(".concept-row summary").click();
    assert.match(await page.locator(".concept-row").innerText(), /Next FSRS review/);
    await capture(page, "concepts");
    await click(page, "Subjects");
}

async function books(first, second) {
    const text = "Sunlight contains many different colours. A prism separates white light into a spectrum. Violet bends more sharply than red. Each wavelength travels differently through glass.";
    const book = await first.context().browser().newPage();
    await book.setContent("<p>" + text + "</p>");
    const pdf = await book.pdf();
    await book.close();
    await first.locator(".build-book").click();
    await first.locator("#book-file").setInputFiles({ name: "Light.pdf", mimeType: "application/pdf", buffer: pdf });
    await click(first, "Preview lessons");
    await first.locator(".book-lesson").first().waitFor();
    assert.match(await first.locator(".book-lesson").first().innerText(), /PDF p\. 1/);
    await capture(first, "book-preview");
    await click(first, "Create course");
    await button(first, "Start round").waitFor();
    const portable = JSON.parse(await download(first, "Save course file"));
    assert.equal(portable.study, undefined);
    assert.equal(portable.pack.topics[0].cards.length, 8);
    await first.reload();
    await first.locator(".book-course").click();
    await second.locator("#course-file").setInputFiles(file(portable));
    await click(second, "Open course");
    await button(second, "Start round").waitFor();
    const q = portable.bank.questions[0];
    const record = { unit: q.unit, topic: q.topic, questionId: q.id, at: Date.now(), right: true, sure: true };
    const ready = first.waitForEvent("download");
    await first.locator(".tile-blue").click();
    const history = JSON.parse(await readFile(await (await ready).path(), "utf8"));
    assert.match(history.subject, /^book-/);
    history.study.results = [record];
    history.study.signals = [{ eventId: "a".repeat(32), at: record.at, unit: q.unit, topic: q.topic, kind: "teach", mode: "self", rating: "retry" }];
    await first.locator("#restore").setInputFiles(file(history));
    await first.getByText(/Merged 1 round/).waitFor();
    assert.equal(await second.locator(".ring b").innerText(), "0");
}

async function pairDevices(first, second) {
    let payload;
    let writes = 0;
    const dav = createServer(async (req, res) => {
        const end = (status, bytes) => { res.writeHead(status); res.end(bytes); };
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, If-Match, If-None-Match");
        res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
        res.setHeader("Access-Control-Expose-Headers", "ETag");
        if (req.method === "OPTIONS") return end(204);
        if (req.headers.authorization !== "Basic " + btoa("demo:local")) return end(401);
        if (req.method === "GET") {
            if (!payload) return end(404);
            res.setHeader("ETag", '"v' + writes + '"');
            return end(200, payload);
        }
        if (req.method !== "PUT") return end(405);
        const data = [];
        for await (const chunk of req) data.push(chunk);
        payload = Buffer.concat(data);
        writes++;
        end(201);
    });
    await new Promise((ready) => dav.listen(0, "127.0.0.1", ready));
    try {
        let key;
        for (const page of [first, second]) {
            await page.locator(".progress-sync > summary").click();
            await page.getByLabel("WebDAV folder").fill(`http://127.0.0.1:${dav.address().port}/study/`);
            await page.getByLabel("WebDAV username").fill("demo");
            await page.getByLabel("WebDAV app password").fill("local");
            if (!key) {
                await click(page, "Create pairing key");
                key = await page.getByLabel("Pairing key").inputValue();
                await page.getByLabel("I saved this key separately").check();
            } else await page.getByLabel("Pairing key").fill(key);
            await click(page, "Sync now");
            await page.locator(".sync-status.good").waitFor();
        }
        await second.waitForFunction(() => document.querySelector(".ring b")?.textContent === "1");
        assert.equal(writes, 1);
        assert(!payload.includes("study-studio-progress"));
        await second.locator(".save-chip").waitFor({ state: "hidden" });
        await second.reload();
        await second.locator(".book-course").click();
        assert.equal(await second.locator(".ring b").innerText(), "1");
        // Delay one restore while a second backup finishes. Neither may replace the other.
        const download = second.waitForEvent("download");
        await second.locator(".tile-blue").click();
        const copy = JSON.parse(await readFile(await (await download).path(), "utf8"));
        assert.equal(copy.study.signals[0].rating, "retry");
        const fork = (n) => file({ ...copy, study: { ...copy.study, results: [{ ...copy.study.results[0], eventId: String(n).repeat(32) }] } });
        await second.evaluate(() => {
            const original = File.prototype.text;
            File.prototype.text = async function () {
                File.prototype.text = original;
                const data = await original.call(this);
                return new Promise((resolve) => { window.releaseImport = () => resolve(data); });
            };
        });
        await second.locator("#restore").setInputFiles(fork(1));
        await second.waitForFunction(() => !!window.releaseImport);
        await second.locator("#restore").setInputFiles(fork(2));
        await second.waitForFunction(() => document.querySelector(".ring b")?.textContent === "2");
        await second.evaluate(() => window.releaseImport());
        await second.waitForFunction(() => document.querySelector(".ring b")?.textContent === "3");
        await second.locator(".save-chip").waitFor({ state: "hidden" });
        await second.reload();
        await second.locator(".book-course").click();
        assert.equal(await second.locator(".ring b").innerText(), "3");
        await click(second, "Remove from library");
        await click(second, "Remove lessons");
        await second.locator(".statistics").waitFor();
        assert.equal(await second.locator(".book-course").count(), 0);
    } finally {
        dav.closeAllConnections();
        dav.close();
    }
}

export async function learningBrowser(browser, url, errors) {
    const pages = [];
    try {
        for (const width of [390, 320]) {
            const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce",
                colorScheme: width === 320 ? "dark" : "light" });
            pages.push(page);
            page.setDefaultTimeout(9000);
            page.on("pageerror", (e) => errors.push(e.message));
            await page.goto(url);
        }
        await tutorAndExports(pages[0]);
        console.log("Passed studio exports, practice import, inline simulation, tutor and concept evidence");
        await books(...pages);
        await pairDevices(...pages);
        console.log("Passed local PDF generation, course transfer and encrypted sync across two browser contexts");
    } finally {
        await Promise.all(pages.map((page) => page.close()));
    }
}
