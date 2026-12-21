// Missed questions return, old mistakes and cases sit on the path, and a new day starts with one minute.
// Uses only the built-in Statistics course, with a backup written here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/** Answers what is left of the cards. A missed card comes back until it is right. Returns how many came back. */
export async function toQuestion(page) {
    const known = new Map();
    let again = 0;
    for (let i = 0; i < 20; i++) {
        const ready = page.getByRole("button", { name: "Question time", exact: true });
        if (await ready.count()) {
            await ready.click();
            return again;
        }
        // By number: a missed card adds a new last slide
        const slide = page.locator(".slide").nth(await page.locator(".slide").count() - 1);
        const prompt = await slide.locator("h1").innerText();
        if (known.has(prompt)) again++;
        const choices = await slide.locator(".choice").allInnerTexts();
        await slide.locator(".choice").nth(known.has(prompt) ? choices.indexOf(known.get(prompt)) : 0).click();
        if (await slide.locator(".choice.right").count()) known.set(prompt, await slide.locator(".choice.right").innerText());
    }
    throw new Error("The cards never ended");
}

export async function friendlyBrowser(browser, url, errors, width, colorScheme) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, reducedMotion: "reduce" });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const capture = async (name) => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/friendly-${width}-${name}.png` });
    };
    /** Picks a right or wrong option, from the exported answer key. */
    const answers = new Map();
    const pick = async (right) => {
        const text = await page.locator(".question h1").innerText();
        const options = page.locator(".option");
        const known = answers.get(text);
        if (right && known === undefined) throw new Error("Unknown answer: " + text);
        await options.nth(right ? known : known === 0 ? 1 : 0).click();
    };
    const backup = async () => {
        const ready = page.waitForEvent("download");
        await page.locator(".tile-blue").click();
        return JSON.parse(await readFile(await (await ready).path(), "utf8"));
    };
    try {
        await page.goto(url);
        await page.locator(".statistics").click();
        await page.locator(".studio-bridge > summary").click();
        await click("Test questions");
        const saving = page.waitForEvent("download");
        await click("Save question file");
        const { bank } = JSON.parse(await readFile(await (await saving).path(), "utf8"));
        const unit = bank.questions[0].unit;
        const original = await backup();
        const topics = [...new Set(bank.questions.filter((q) => q.unit === unit).map((q) => q.topic))];
        for (const q of bank.questions) answers.set(q.text, q.answer);
        const DAY = 86_400_000;
        const result = (lesson, check, ago, right) => ({ unit, topic: topics[lesson - 1], questionId: `statistics/1/${lesson}/check/${check}`,
            at: Date.now() - ago * DAY, right, sure: true });
        // Three days in a row, then too many missed days, with two old mistakes left open.
        original.study = { shown: [], results: [result(1, 0, 8, true), result(1, 1, 7, false), result(2, 0, 7, true), result(2, 1, 6, false), result(1, 2, 6, true)] };
        await page.locator("#restore").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(original)) });
        await page.getByText(/Merged 5 rounds/).waitFor();
        await page.getByText(/Your 3 days are waiting. Answer 3 questions/).waitFor();
        await page.evaluate(() => scrollTo(0, 0));
        await capture("home");
        await page.locator(".side-stops").first().scrollIntoViewIfNeeded();
        await page.locator(".node.fix").click();
        await page.getByText(/2 questions you missed before today/).waitFor();
        await page.waitForTimeout(400);
        await capture("stops");
        await click("Fix them");
        await page.getByText("Fix past mistakes · 1 of 2").waitFor();
        await click("Close");
        await page.locator(".node.fix").click();
        await click("Fix them");
        /** Fails unless the new screen's heading gets the focus. */
        const headingFocus = () => page.waitForFunction(() => document.activeElement?.tagName === "H1", null, { timeout: 2000 });
        await headingFocus();
        await pick(false);
        await click("Sure");
        await click("Check");
        await page.getByText("Not quite yet").waitFor();
        assert.equal(await page.locator(".returns").count(), 1);
        await capture("mistake");
        // Looking at the plan does not lose the rest of the run
        await click("View my plan");
        await click("Back to your lesson");
        await page.getByText("Fix past mistakes · 2 of 2").waitFor();
        await headingFocus();
        await pick(true);
        await click("Sure");
        await click("Check");
        await click("Continue");
        await page.getByText("One more look · 1 of 1").waitFor();
        await pick(false);
        await click("Next question");
        await page.getByText("One more look · 2 of 2").waitFor();
        await headingFocus();
        await pick(true);
        await page.getByText("You’ve got it now").waitFor();
        await click("Continue");
        await page.getByText("1 of 2 right first time").waitFor();
        await page.getByText("2 questions, on another day").waitFor();
        await page.getByText(/Answer 1 more question today/).waitFor();
        await capture("step");
        await click("Stop here for today");
        assert.equal(await page.locator(".node.fix").count(), 0, "a mistake waits for another day");
        assert.equal(await page.locator(".quick").count(), 0, "the easy start is for the first answer of the day");
        assert.equal((await backup()).study.results.length, 7, "practice returns are not recorded");
        await page.locator(".node.case").first().click();
        await click("Open case");
        await page.locator(".case-decision .plain").first().click();
        await capture("case");
        await click("Back to the map");
        // The third answer of the day brings the count back: three days, and today.
        await click("Start review").catch(() => click("Start round"));
        await toQuestion(page);
        await pick(true);
        await click("Unsure");
        await click("Check");
        await click("Continue");
        await page.locator(".habit").getByText("4 study days").waitFor();
        await click("Stop here for today");
        await click("Subjects");
        await page.locator(".physics").click();
        await page.locator(".quick").click();
        await toQuestion(page);
        assert.equal(await page.locator(".option").count() > 1, true);
        await page.close();
        console.log(`Passed fix stop, returns, earned-back days, case stop and one-minute start at ${width}px`);
    } finally {
        if (!page.isClosed()) await page.close();
    }
}
