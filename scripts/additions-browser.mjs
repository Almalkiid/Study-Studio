// Skip and gold tests, the celebration, reading aloud, sounds, larger text and the calendar reminder.
// Uses only the built-in Statistics course, with a backup written here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { toQuestion } from "./friendly-browser.mjs";

export async function additionsBrowser(browser, url, errors, width, colorScheme, text) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, reducedMotion: "reduce" });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => errors.push(e.message));
    // Stands in for the device: what would be said, and how many notes would play
    await page.addInitScript(() => {
        window.said = [];
        window.notes = 0;
        const voices = [{ name: "Cloud", lang: "en-US", localService: false, default: true }, { name: "Local", lang: "en-GB", localService: true, default: false }];
        const synth = Object.assign(new EventTarget(), { getVoices: () => voices, cancel: () => window.said.push("(stop)"), speak: (u) => window.said.push(u.voice.name + ": " + u.text) });
        Object.defineProperty(window, "speechSynthesis", { value: synth });
        window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (at) { window.notes++; start.call(this, at); };
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const said = () => page.evaluate(() => window.said);
    const notes = () => page.evaluate(() => window.notes);
    const capture = async (name) => {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth
            ? [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.className || e.tagName) : []);
        assert.deepEqual(wide, [], name + " overflow");
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/additions-${width}-${name}.png` });
    };
    const answers = new Map();
    const pick = async (right) => {
        const known = answers.get(await page.locator(".question h1").innerText());
        await page.locator(".option").nth(right ? known : known === 0 ? 1 : 0).click();
    };
    const save = async (press) => {
        const ready = page.waitForEvent("download");
        await press();
        const file = await ready;
        return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
    };
    const backup = async () => JSON.parse((await save(() => page.locator(".tile-blue").click())).text);
    const headingFocus = () => page.waitForFunction(() => document.activeElement?.tagName === "H1", null, { timeout: 2000 });
    /** The path runs through every stop, also right after the text size changes. */
    const onPath = async () => {
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))));
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".path")].flatMap((path) => {
            const road = path.querySelector(".road"), box = path.getBoundingClientRect(), length = road.getTotalLength();
            const points = Array.from({ length: 1500 }, (_, i) => road.getPointAtLength(length * i / 1499));
            return [...path.querySelectorAll(".stop-wrap > .stop > .node")].filter((n) => {
                const r = n.getBoundingClientRect(), x = r.left + r.width / 2 - box.left, y = r.top + r.height / 2 - box.top;
                return !points.some((p) => Math.hypot(p.x - x, p.y - y) < 4);
            }).map((n) => n.getAttribute("aria-label"));
        })), []);
    };
    /** A coin's picture stands out from the coin (3 to 1), apart from locked ones. */
    const clearCoins = async () => assert.deepEqual(await page.evaluate(() => {
        const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
        const light = (colour) => {
            ctx.fillStyle = colour; ctx.fillRect(0, 0, 1, 1);
            const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        return [...document.querySelectorAll(".node:not(.locked, .soon)")].flatMap((node) => {
            const probe = node.appendChild(document.createElement("i"));
            probe.style.background = "var(--base)";
            const [low, high] = [light(getComputedStyle(probe).backgroundColor), light(getComputedStyle(node).color)].sort((a, b) => a - b);
            probe.remove();
            const ratio = (high + 0.05) / (low + 0.05);
            return ratio < 3 ? [`${node.className} ${ratio.toFixed(2)}`] : [];
        });
    }), []);
    /** An open card on the map is whole inside its world, and its words are easy to read. */
    const wholeCard = async (name) => {
        await page.waitForTimeout(400);
        const { cut, faint } = await page.locator(".pop").evaluate((pop) => {
            const a = pop.getBoundingClientRect(), b = pop.closest(".world").getBoundingClientRect();
            const light = (c) => { const [r, g, l] = c.match(/[\d.]+/g).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * l; };
            const back = light(getComputedStyle(pop).backgroundColor);
            const faint = [...pop.querySelectorAll("b, .muted, .again-link")].filter((e) => {
                const front = light(getComputedStyle(e).color);
                return (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05) < 4.5;
            }).map((e) => e.textContent);
            return { cut: a.top < b.top || a.bottom > b.bottom || a.left < b.left || a.right > b.right, faint };
        });
        assert.deepEqual([cut, faint], [false, []], name);
    };
    const sit = async (rights) => {
        for (const [i, right] of rights.entries()) {
            await headingFocus();
            await pick(right);
            assert.equal(await page.locator(".option.right, .option.wrong, .verdict-card, .segments .miss").count(), 0, "nothing is marked during a test");
            await click(i + 1 === rights.length ? "See the result" : "Next question");
        }
    };
    try {
        await page.goto(url);
        await page.locator(".statistics").click();
        await page.locator(".studio-bridge > summary").click();
        await click("Test questions");
        const { bank } = JSON.parse((await save(() => click("Save question file"))).text);
        for (const q of bank.questions) answers.set(q.text, q.answer);
        const units = [...new Set(bank.questions.map((q) => q.unit))];

        // Settings
        await click("Settings");
        await page.locator("#settings").getByText("Sounds").click();
        assert.equal(await notes(), 2, "turning sounds on plays a sample");
        await page.locator("#settings").getByText("Read cards aloud").click();
        await click(text === 130 ? "Larger" : text === 115 ? "Large" : "Standard");
        assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)), 16 * text / 100);
        await onPath();
        await clearCoins();
        assert.equal(await page.locator(".buddy .guide").getAttribute("data-friend"), "panda", "the red panda comes first");
        await click("Fox cub");
        assert.equal(await page.locator(".buddy .guide").getAttribute("data-friend"), "fox", "the map changes at once");
        await page.locator(".time").fill("07:30");
        const event = await save(() => click("Add to my calendar"));
        assert.match(event.name, /\.ics$/);
        assert.match(event.text, /DTSTART:\d{8}T073000\r\n/);
        assert.match(event.text, /RRULE:FREQ=DAILY\r\n/);
        await capture("settings");
        await page.reload();
        await page.locator(".statistics").click();
        await click("Settings");
        assert.equal(await page.locator(".time").inputValue(), "07:30", "settings stay on the device");
        assert.deepEqual([...new Set(await page.locator(".guide:not(.friends .guide)").evaluateAll((all) => all.map((g) => g.dataset.friend)))], ["fox"], "one friend everywhere");
        // The path runs through every stop
        await onPath();
        await page.waitForFunction(() => document.fonts.check("16px 'Nunito Variable'"));

        // A lesson reads itself; the speaker stops it, and only a voice on this device is used
        await page.evaluate(() => scrollTo(0, 0));
        await capture("home");
        await click("Start round");
        await page.waitForFunction(() => window.said.length > 0);
        assert.match((await said())[0], /^Local: /);
        await click("Stop reading");
        assert.equal((await said()).at(-1), "(stop)");
        await click("Read this card aloud");
        await capture("card");
        await page.locator(".choice").first().click();
        assert.equal((await said()).at(-1), "(stop)", "answering stops the voice");
        await capture("answer");
        await click("Close");

        // Skip test: a pass opens the next unit and is saved as one ordinary exam
        const skips = () => page.getByRole("button", { name: /Take the skip test/ });
        const offers = await skips().count();
        assert.equal(offers, units.length);
        await skips().first().scrollIntoViewIfNeeded();
        await capture("map");
        await skips().first().click();
        await page.getByText("Answers and explanations come at the end.").waitFor();
        await capture("skip");
        const played = await notes();
        await sit([true, true, false, true, true]);
        await page.getByText("Skipped", { exact: true }).waitFor();
        await page.waitForFunction((n) => window.notes >= n, played + 4);
        assert.equal(await notes(), played + 4, "only the celebration makes a sound");
        assert.equal(await page.locator(".test-miss").count(), 1);
        assert.equal(await page.locator(".cheer").count(), 1);
        await capture("skipped");
        await page.locator(".test-miss").scrollIntoViewIfNeeded();
        await capture("skipped-miss");
        await click("Continue on the map");
        assert.equal(await skips().count(), offers - 1);
        const record = await backup();
        const first = record.study.exams[0].id.slice("skip:".length);
        assert.deepEqual([record.study.exams.length, record.study.results.length, units.includes(first)], [1, 0, true]);
        assert.equal(await page.locator(".node.cleared").count(), 1);
        await page.locator(".node.cleared").click();
        await page.getByText(/The gold test opens tomorrow/).waitFor();
        await wholeCard("passed boss");
        await page.locator(".node.cleared").click();

        // A failed skip test changes nothing and is not offered again today
        await skips().first().click();
        await sit([false, false, false, false, false]);
        await page.getByText("Not yet", { exact: true }).waitFor();
        assert.equal(await page.locator(".cheer").count() + await button("Try again").count(), 0);
        await click("Back to the map");
        assert.equal(await skips().count(), offers - 2);
        assert.equal(await page.locator(".node.fix").count(), 0);

        // The next day: the gold test
        const later = await backup();
        for (const e of later.study.exams) { e.at -= 86_400_000; e.eventId = "a".repeat(31) + later.study.exams.indexOf(e); }
        await page.locator("#restore").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(later)) });
        await page.getByText(/2 assessments/).waitFor();
        const boss = page.locator(".node.cleared");
        await boss.scrollIntoViewIfNeeded();
        assert.match(await boss.getAttribute("aria-label"), /gold test ready/);
        await page.getByText("Gold test", { exact: true }).waitFor();
        await capture("gold-bubble");
        await boss.click();
        await wholeCard("gold test ready");
        await capture("gold-ready");
        // The last boss of a world has the least room for its card
        const all = await backup();
        all.study.exams.push({ ...all.study.exams[0], id: "boss:" + units.at(-1), eventId: "c".repeat(32) });
        await page.locator("#restore").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(all)) });
        await page.getByText(/1 assessment /).waitFor();
        await page.locator(".node.cleared").last().click();
        await wholeCard("last boss");
        await capture("gold-last");
        await page.locator(".node.cleared").first().click();
        await click("Take the gold test");
        await sit([true, true, true, true, true]);
        await page.getByText("Gold", { exact: true }).waitFor();
        await capture("gold");
        await click("Continue on the map");
        // Reaching the day's goal
        const goal = await backup();
        const at = Date.now() - 1000;
        goal.study.results = bank.questions.slice(-4).map((q, i) => ({ unit: q.unit, topic: q.topic, questionId: q.id, at: at + i, right: i > 0, sure: true, eventId: "b".repeat(31) + i }));
        await page.locator("#restore").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(goal)) });
        await page.getByText(/Merged 4 rounds/).waitFor();
        await click("Start review").catch(() => click("Start round"));
        await toQuestion(page);
        await pick(true);
        await click("Read the question aloud");
        await click("Sure");
        await click("Check");
        assert.equal((await said()).at(-1), "(stop)", "checking stops the voice");
        await click("Continue");
        await page.getByText("Done", { exact: true }).waitFor();
        await page.locator(".cheer").waitFor();
        await capture("goal");
        await click("Home");
        await clearCoins();
        const won = page.locator(".node.boss.passed").first();
        await won.scrollIntoViewIfNeeded();
        assert.match(await won.getAttribute("aria-label"), /Gold$/);
        await capture("gold-map");
        console.log(`Passed skip and gold tests, reading aloud, sounds, reminder and ${text}% text at ${width}px`);
    } finally {
        await page.close();
    }
}
