// Run after npm run build. Tests the bundled app without opening any personal files.
import { additionsBrowser } from "./additions-browser.mjs";
import { bookPracticeBrowser } from "./book-practice-browser.mjs";
import { coachingBrowser } from "./coaching-browser.mjs";
import { friendlyBrowser, toQuestion } from "./friendly-browser.mjs";
import { learningBrowser } from "./learning-browser.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = server.resolvedUrls.local[0];
const errors = [];

async function exercise(width, colorScheme) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, reducedMotion: "reduce" });
    page.setDefaultTimeout(4500);
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const capture = async (name) => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${width}-${name}.png` });
    };
    const file = (data) => ({ name: "test.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
    await page.goto(url);
    await page.locator(".course-cover.physics").waitFor();
    await capture("subjects");
    await page.locator(".course-cover.statistics").click();
    await button("Start round").waitFor();
    await capture("overview");
    await page.locator(".open-lab").click();
    const waits = page.getByRole("slider", { name: "Longest wait" });
    await waits.press("End");
    for (let n = 0; n < 5; n++) await waits.press("ArrowLeft");
    await page.getByText(/Exactly!/).waitFor();
    await capture("stats");
    await click("Reset experiment");
    assert.equal(await waits.inputValue(), "8");
    await click("Back to subject");
    await click("Start round");
    await page.locator(".choice").first().click();
    await click("Next card");
    await click("Say more");
    await page.locator(".more-idea").waitFor();
    await capture("more");
    await button("Next card").last().click();
    await button("Say more").last().click();
    await page.locator(".more-idea").nth(1).waitFor();
    assert.equal(new Set(await page.locator(".more-idea").allTextContents()).size, 2);
    await button("Next card").last().click();
    await toQuestion(page);
    await page.locator(".option").first().click();
    assert(await button("Check").isDisabled(), "confidence must be explicit");
    await click("Unsure");
    await click("Check");
    await click("Back to the map");
    await page.locator(".save-chip").waitFor({ state: "hidden" });
    assert.equal(await page.locator(".ring b").innerText(), "1");
    await click("Subjects");
    await page.locator(".physics").click();
    assert.equal(await page.locator(".ring b").innerText(), "0");
    await page.locator(".open-lab").click();
    const force = page.getByRole("slider", { name: "Net force" });
    const mass = page.getByRole("slider", { name: "Total mass" });
    await mass.press("ArrowRight");
    await mass.press("ArrowRight");
    await page.getByText(/halved the acceleration/).waitFor();
    await force.press("Home");
    await page.getByText(/Exactly!/).waitFor();
    await capture("physics");
    await click("Reset experiment");
    assert.equal(await force.inputValue(), "6");
    await click("Back to subject");
    await click("Subjects");
    await page.locator(".personal").click();
    // An entirely synthetic personal bank and pack exercise the original import flow.
    const unit = "Study Unit 1: Fruit";
    const q = { id: "demo", section: "Garden", topic: "Fruit", unit,
        text: "Which is a fruit?", options: ["Apple", "Chair"], answer: 0, explanation: "An apple is a fruit." };
    const bank = { name: "Demo", sections: [{ name: q.section, weight: 1 }], questions: [q] };
    const personal = { app: "test-prep-studio", version: 1, bank, progress: { attempts: [], settings: { setSize: 10 } } };
    const cards = Array.from({ length: 8 }, (_, i) => ({ id: "demo" + i, angle: i >= 4,
        kind: i % 2 ? "pick" : "explain", prompt: q.text, choices: q.options, answer: 0, why: q.explanation }));
    const pack = (topic) => ({ subject: "Demo", topics: [{ unit, topic, cards }] });
    await page.locator("#bank").setInputFiles(file({ ...personal, bank: { ...bank, sections: [null] } }));
    await page.getByText(/not a Test Prep Studio question file/).waitFor();
    await page.locator("#bank").setInputFiles(file(personal));
    await page.getByRole("heading", { name: "Open your study pack" }).waitFor();
    await page.locator("#pack").setInputFiles(file(pack("Fruit")));
    await button("Start round").waitFor();
    await page.locator("#pack").setInputFiles(file(pack("Music")));
    await page.getByText(/existing pack is unchanged/).waitFor();
    const oldResult = { questionId: "demo", topic: "Fruit", right: true, sure: true, at: Date.now() };
    await page.locator("#restore").setInputFiles(file({ format: "study-studio-progress", schemaVersion: 1,
        study: { results: [oldResult], shown: [] } }));
    await page.getByText(/Merged 1 round/).waitFor();
    await page.locator(".save-chip").waitFor({ state: "hidden" });
    await page.reload();
    assert.match(await page.locator(".personal").innerText(), /1 of 1 topics passed/);
    await page.locator(".statistics").click();
    assert.equal(await page.locator(".ring b").innerText(), "1");
    const downloading = page.waitForEvent("download");
    await page.locator(".tile-blue").click();
    const backup = JSON.parse(await readFile(await (await downloading).path(), "utf8"));
    assert.equal(backup.subject, "statistics");
    assert.equal(backup.study.results.length, 1);
    assert.equal(backup.study.shown.length, 4);
    await click("Subjects");
    await page.locator(".physics").click();
    await page.locator("#restore").setInputFiles(file(backup));
    await page.getByText(/Choose a valid progress backup/).waitFor();
    assert.equal(await page.locator(".ring b").innerText(), "0");

    // Start from a past pass. An unsure review must survive a failed save, a retry and a reload.
    const past = { unit: "Study Unit 1: Describing motion", topic: "Distance and displacement",
        questionId: "physics/1/1/check/0", at: Date.now() - 4 * 86400000, right: true, sure: true };
    const due = { ...backup, subject: "physics", study: { results: [past], shown: [] } };
    await page.locator("#restore").setInputFiles(file(due));
    await page.getByText(/FSRS review due|Independent check due/).first().waitFor();
    await click("Start review");
    await page.locator(".choice").first().click();
    await click("Next card");
    await toQuestion(page);
    await page.locator(".option").first().click();
    await click("Unsure");
    await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
            if (args[1] !== "physics:study") return put.apply(this, args);
            IDBObjectStore.prototype.put = put;
            throw new DOMException("Storage full", "QuotaExceededError");
        };
    });
    await click("Check");
    await click("Minimize");
    await click("Back to the map");
    await click("Subjects");
    await page.getByText("Unsaved progress").waitFor();
    await page.locator(".physics").click();
    const recovery = page.waitForEvent("download");
    await click("Back up now");
    const recovered = JSON.parse(await readFile(await (await recovery).path(), "utf8"));
    assert.equal(recovered.study.results.length, 2);
    assert.equal(recovered.study.results[1].sure, false);
    await click("Retry save");
    await page.locator(".save-warning, .save-chip").first().waitFor({ state: "hidden" });
    await page.reload();
    await page.locator(".physics").click();
    await button("Start review").waitFor();
    assert.match(await page.locator(".next-up").innerText(), /Recheck after (a miss|an unsure answer)/);
    assert.equal(await page.locator(".stars i.on").count(), 2);
    await capture("review");
    await page.close();
    console.log(`Passed ${width}px ${colorScheme}`);
}

try {
    await additionsBrowser(browser, url, errors, 390, "light", 100);
    await additionsBrowser(browser, url, errors, 320, "dark", 130);
    await additionsBrowser(browser, url, errors, 1280, "light", 115);
    await friendlyBrowser(browser, url, errors, 390, "light");
    await friendlyBrowser(browser, url, errors, 320, "dark");
    await friendlyBrowser(browser, url, errors, 1280, "light");
    await coachingBrowser(browser, url, errors);
    await bookPracticeBrowser(browser, url, errors);
    await learningBrowser(browser, url, errors);
    await exercise(390, "light");
    await exercise(320, "dark");
    await exercise(1280, "light");
    assert.deepEqual(errors, []);
} finally {
    await browser.close();
    await server.close();
}
