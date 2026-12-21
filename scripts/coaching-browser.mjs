// Exercise one continuous course journey. No API key, microphone or network service is required.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { toQuestion } from "./friendly-browser.mjs";

export async function coachingBrowser(browser, url, errors) {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 }, colorScheme: "dark", reducedMotion: "reduce" });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const capture = async (name) => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png`, fullPage: true });
    };
    const backup = async () => {
        const ready = page.waitForEvent("download");
        await page.locator(".tile-blue").click();
        return JSON.parse(await readFile(await (await ready).path(), "utf8"));
    };
    const draft = "I think the middle position matters when a high value distorts the mean.";
    let calls = 0;
    try {
        await page.route("https://generativelanguage.googleapis.com/**", async (route) => {
            const body = route.request().postDataJSON();
            assert.equal(body.store, false);
            const data = JSON.parse(body.input.split("\n").at(-1));
            ++calls;
            const reply = data.lesson ? {
                learnerQuote: data.answer, evidence: data.lesson.explanation.slice(0, 90), clue: data.lesson.question.slice(0, 80),
                rule: "Compare the two measures of centre.", accuracy: "Review the key.", reasoning: "Show each position.",
                completeness: "Include all values.", application: "Try an even count.", clarity: "Name each measure.",
                followUp: "What changes if you remove the highest value?",
            } : {
                hypothesis: "The mean and median may be mixed up.", evidence: data.opening.explanation,
                probe: "Were you adding all five values?", yes: "Check the middle position first.", no: "Label the ordered values.",
            };
            const json = { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(reply) }] }] };
            await route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
        });
        await page.goto(url);
        await page.locator(".personal").click();
        await page.locator(".audit-preview > summary").click();
        await click("Expand to 3,000 preferred payments");
        await click("No, half the population was excluded");
        assert.equal(await button("Save reflection").count(), 0);
        await page.getByRole("slider", { name: "Other payments late" }).press("End");
        await page.getByText(/All payments · 10\.5%/).waitFor();
        await capture("audit-preview");
        await click("Subjects");
        await page.locator(".statistics").click();
        await click("Knowledge graph");
        await page.getByLabel("Focus topic").selectOption("0");
        await page.locator(".graph-edit > summary").click();
        await page.getByLabel("Add prerequisite").selectOption("1");
        await page.getByText(/would create a cycle/).waitFor();
        assert(await button("Add link").isDisabled());
        await page.getByLabel("Add prerequisite").selectOption("2");
        await click("Add link");
        await page.locator(".graph-edit").getByText(/^Linked /).waitFor();
        await capture("knowledge-graph");
        await click("Study this topic");
        await page.locator(".choice").first().click();
        await click("Next card");
        for (let i = 0; i < 2; i++) {
            await button("Got it").last().click();
            await button("Next card").last().click();
        }
        await toQuestion(page);
        assert.equal(await page.locator(".coach").count(), 0);
        await page.locator(".option").first().click();
        await click("Unsure");
        await click("Check");
        await page.locator(".case-panel > summary").click();
        await click("10 min");
        await click("3.5 min");
        await page.locator(".case-ai > summary").click();
        if (await button("Gemini API").count()) await click("Gemini API");
        assert.equal(calls, 0);
        await page.getByLabel("Diagnosis Gemini key").fill("dummy-key");
        await click("Ask Gemini about my reasoning");
        await click("Yes");
        await page.getByText("Check the middle position first.").waitFor();
        await click("I mixed up two ideas");
        await click("Save reflection");
        await page.getByText(/Reflection recorded/).waitFor();
        await capture("diagnosis");
        await page.locator(".case-panel > summary").click();
        await page.locator(".coach > summary").click();
        await page.getByLabel("Your explanation", { exact: true }).fill(draft);
        await click("Review it myself");
        await click("Revise my explanation");
        await click("Ask AI for feedback");
        if (await button("Google Gemini").count()) await click("Google Gemini");
        assert.equal(calls, 1);
        await page.getByLabel("Teach-back Gemini key").fill("dummy-key");
        await click("Gemini feedback");
        await page.getByText("AI reasoning diagram").waitFor();
        assert.equal(await page.locator(".coach-review dt").count(), 5);
        await click("Partly clear");
        await page.getByText(/Your self-rating/).waitFor();
        await capture("teach-back");
        await click("See topic links");
        assert.equal(await page.getByLabel("Focus topic").inputValue(), "0");
        await click("Back to your lesson");
        await click(await button("Skip for now").count() ? "Skip for now" : "Stop here for today");
        if (await button("Stop here for today").count()) await click("Stop here for today");
        const data = await backup();
        assert.equal(calls, 2);
        assert.equal(data.study.results.length, 1);
        assert.deepEqual(data.study.signals.map((s) => s.kind), ["link", "case", "teach"]);
        for (const privateText of ["dummy-key", draft, "Name each measure.", "Check the middle position first."])
            assert(!JSON.stringify(data).includes(privateText));
        await page.locator(".save-chip").waitFor({ state: "hidden" });
        await page.reload();
        await page.locator(".statistics").click();
        await click("My plan");
        await click("Catch up");
        await page.getByLabel("Lessons to suggest").selectOption("1");
        assert.equal(await page.locator(".plan-step").count(), 1);
        assert.match(await page.locator(".learner-profile").innerText(), /1 case reflection.*1 teach-back/);
        await capture("learning-plan");
        await click("Scenarios");
        await click("4 min");
        await page.getByText(/New conditions/).waitFor();
        await click("4 min");
        await capture("case-practice");
        await click("Knowledge graph");
        await page.getByLabel("Focus topic").selectOption("0");
        await page.locator(".graph-edit > summary").click();
        await page.getByRole("button", { name: /^Remove link to/ }).click();
        await click("Back to subject");
        const updated = await backup();
        assert.equal(updated.study.signals.at(-1).active, false);
        assert.deepEqual(data.study.results, updated.study.results);
        console.log("Passed graph, plan, audit preview, both scenario paths, diagnosis, teach-back and private progress checks");
    } finally {
        await page.close();
    }
}
