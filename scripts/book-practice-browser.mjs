// Use a synthetic passage and intercept every Gemini request before it leaves the browser.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const passage = [
    "Private notes about a lesson.",
    "A prism separates white light into a spectrum.",
    "Violet bends more sharply than red.",
    "Each wavelength travels differently through glass.",
];
const reply = {
    concept: "Dispersion", quote: passage[2], goal: "Compare how red and violet light bend.",
    example: "A prism splits sunlight. The violet ray bends more than red.",
    question: "Which ray changes direction more in the prism?",
    choices: ["Red", "Violet", "Both equally"], answer: 1,
    reason: "Violet bends more sharply, so it changes direction more.",
};

export async function bookPracticeBrowser(browser, url, errors) {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 }, colorScheme: "dark", reducedMotion: "reduce" });
    page.setDefaultTimeout(9000);
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const field = page.locator(".book-ai input[type=password]");
    const requests = [];
    const submit = async () => {
        if (await button("Gemini API").count()) await click("Gemini API");
        await field.fill("synthetic");
        await click("Send excerpts to Gemini");
    };
    try {
        await page.route("https://generativelanguage.googleapis.com/**", async (route) => {
            requests.push(route.request().postDataJSON().input);
            const text = JSON.stringify(requests.length === 1 ? { ...reply, quote: "A fabricated quotation." } : reply);
            const json = { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text }] }] };
            await route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
        });
        await page.goto(url);
        await page.locator(".build-book").click();
        await page.locator("#book-file").setInputFiles({
            name: "science.md", mimeType: "text/markdown", buffer: Buffer.from(passage.join("\n")),
        });
        await click("Preview lessons");
        await click("Add AI practice");
        await page.locator(".book-source input").first().uncheck();
        assert.equal(requests.length, 0);
        await submit();
        await page.locator(".book-ai .note.bad").waitFor();
        assert(!requests[0].includes(passage[0]));
        assert(requests[0].includes(passage[2]));
        assert(!requests[0].includes("science.md"));
        assert.equal(await field.inputValue(), "");
        await submit();
        await page.locator(".book-ai-card").waitFor();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await click("Approve both cards");
        await page.getByText(/10 cards/).waitFor();
        await click("Undo");
        await page.getByText(/8 cards/).waitFor();
        await click("Add AI practice");
        await submit();
        await click("Approve both cards");
        await click("Create course");
        const download = page.waitForEvent("download");
        await click("Save course file");
        const course = JSON.parse(await readFile(await (await download).path(), "utf8"));
        assert.equal(course.pack.topics[0].cards.length, 10);
        assert(!JSON.stringify(course).includes('"passages"'));
        assert(!JSON.stringify(course.bank).includes(reply.question));
        await click("Start round");
        await page.locator(".choice").first().click();
        await click("Next card");
        await button("Got it").last().click();
        await button("Next card").last().click();
        await page.getByText(/AI · Dispersion/).waitFor();
        console.log("Passed AI book excerpt selection, quote rejection, approval, undo, transfer and lesson practice");
    } finally {
        await page.close();
    }
}
