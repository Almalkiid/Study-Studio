# Study Studio feed pilot: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-first study app where one round is 3–4 short "answer something" cards on one topic, then one exam question from the user's own bank, and the answer decides the next round.

**Architecture:** Rebuilt on branch `feed-pilot` with Test Prep Studio's stack and look. `main` keeps ChatGPT's v0.3 untouched. Pure logic in `src/core/` (packs, rounds, picking), a Preact UI in `src/ui/`, and browser storage through `idb-keyval`. Feed cards are original content in `packs/`. The question bank is never in the repo: the user opens Test Prep's backup file once.

**Tech Stack:** TypeScript, Preact, Vite, idb-keyval, Vitest. These are copied from `~/Projects Apps/test-prep-studio`.

**Spec:** Ed's requests in chat, 5 Dec 2026:
- "short and answering"
- "Not only feed. After the feed it get one question mcq to test your understanding and adjust next feed accordingly"
- the rules table below
- "Ok" to a 3-day trial on CIA Unit 14 on the iPhone

## Prior-art audit (Rule 6)

| | |
|---|---|
| Searched | `gh search repos` with 20 queries (tiktok learning, swipe learning feed, doomscroll learning, scroll to learn, pdf to interactive lesson, …); a web research agent; `grep export` in test-prep-studio/src |
| Found | reymean/netscroll (closest: certification-exam swipe feed, second chance, daily-goal stop; no licence), egegungordu/ap-scroll, ongyixin/scrollabus, Nutlope/pdf-to-interactive-lesson; Test Prep Studio's `hock.ts`, `types.ts`, `session.ts` `readBackup`, `parts.tsx`, `app.css`, `publish.yml` |
| Closest existing | Test Prep Studio (our own code), for everything except the feed and round logic |
| Reuse unchanged | ~45%: types, backup reading, section names, icons, colours and layout CSS, build and publish setup |
| Adapt | ~20%: the store (new keys), the app shell (new screens) |
| Genuinely new | ~35%: pack format and validator, round engine, feed and check screens, Unit 14 cards |
| Why new code is unavoidable | No project with a licence does short cards → one bank question → adapted next round. NetScroll has no licence, so it serves only as a design model. |

## The rules (from the spec)

| Check answer | Next round |
|---|---|
| Right and sure | New topic. This one comes back for review 3 days later. |
| Right but unsure | 2 "another angle" cards on the same topic, then a different question |
| Wrong (1st) | Why your choice is wrong, then 2 "another angle" cards, then a different question |
| Wrong (2nd in a row on the topic) | Topic marked **weak**: shown on Home and pointed to Flashcard Studio. Moves on. |

- A **daily goal of 5 rounds**. After 5, the app shows "Done for today" with an optional "One more". It never scrolls endlessly.
- A **round** is one topic: 3–4 feed cards, then 1 check question.

## Global Constraints

- No question bank, book text or HOCK wording in the repository. Cards are original wording, and their facts are checked against `HOCK Unit 14 - Workpapers.pdf`.
- Phone first: 390 px wide works with one thumb. The look matches Test Prep Studio, from its `app.css` colours and components.
- Check questions come only from the loaded bank, matched by the exact topic string (for example `Organize Information in Workpapers`).
- Any work on `main`, and switching on Pages, needs Ed's yes.
- No commit attributions.

## Review Focus

1. **Bank not loaded, or no questions for a pack's topic:** the app says what to load and never shows an empty check. *Test in Task 3:* `pickCheck` returns `null` and Home shows "Open your question file".
2. **All check questions on a topic used up:** reuse the least recently seen question rather than failing. *Test in Task 3.*
3. **A round spanning midnight, and the daily count:** rounds count on the day they finish, using the local day (Test Prep's `dayOf`). *Test in Task 3.*
4. **A pack's topic string differs from the bank's:** the validator fails the build. *Test in Task 2:* real-bank check with `BANK_FILE`, skipped without it.
5. **Storage cleared or unavailable:** progress is lost but the app still opens, and the bank can be loaded again. *Test in Task 4 by hand:* a private window.

---

### Task 1: Scaffold from Test Prep Studio

**Files:**
- Delete on this branch: ChatGPT's `src/*`, `tests/*`, `examples/`, `index.html`, `vite.config.js`, `tsconfig.json`, `package.json`, `.github/workflows/ci.yml`. They stay on `main`.
- Copy from test-prep-studio: `tsconfig.json`, `src/core/types.ts`, `src/core/hock.ts` (only `fullName` and `withFullNames` are needed; copy the file unchanged), `src/core/session.ts` (for `readBackup`), `src/ui/parts.tsx`, `src/ui/app.css`, and `.github/workflows/publish.yml`. Deploys come only from `main`.
- Create: `package.json` (name `study-studio`, version `0.4.0`, the same deps and scripts as Test Prep without `build:plugin`), `index.html` (copy Test Prep's, title "Study Studio"), `src/ui/main.tsx` (mounts `App`)

- [ ] Step 1: Copy and create the files. `npm install`.
- [ ] Step 2: Run `npm run build`. Expected: built, no type errors.
- [ ] Step 3: Commit: "Start the feed pilot from Test Prep Studio's base".

### Task 2: Pack format, validator, and the Unit 14 pack

**Files:**
- Create: `src/core/pack.ts`, `packs/cia-part-2-unit-14.json`, `test/pack.test.ts`

**Interfaces:**
- Produces:
  - `type CardKind = "explain" | "myth" | "pick" | "scenario" | "spot"`
  - `interface Card { id: string; kind: CardKind; prompt: string; choices: string[]; answer: number; why: string; angle?: boolean }`. `angle: true` marks an "another angle" card. `why` is at most 2 sentences.
  - `interface TopicPack { unit: string; topic: string; cards: Card[] }`
  - `interface Pack { subject: string; topics: TopicPack[] }`
  - `checkPack(p: unknown): string[]` returns problems, and an empty array means valid.

Rules for `checkPack`:
- Ids are unique.
- `choices` has 2–4 entries, and `answer` is in range.
- Each topic has at least 4 normal cards and at least 4 `angle` cards.
- `why` is at most 240 characters, and `prompt` at most 200.
- `myth` has exactly the choices `["Myth","Fact"]`.

- [ ] Step 1: Tests:
  - a valid pack gives `[]`
  - a duplicate id is reported
  - `answer` out of range is reported
  - a topic with 3 normal cards is reported
  - the shipped Unit 14 pack passes
  - with `BANK_FILE` set, every pack `topic` equals a bank topic of the same `unit`
- [ ] Step 2: Run `npx vitest run test/pack.test.ts`. Expected: FAIL.
- [ ] Step 3: Implement `checkPack`.
- [ ] Step 4: Write the Unit 14 pack:
  - the 4 bank topics, 4 normal and 4 angle cards each (32 cards)
  - mixed kinds, each topic having at least one `scenario`
  - facts checked against `HOCK Unit 14 - Workpapers.pdf`, read locally and never committed
  - a fun, plain voice, with no wording copied
- [ ] Step 5: Run the tests, then the real-bank check with `BANK_FILE` set to Ed's Test Prep backup. Expected: PASS.
- [ ] Step 6: Commit: "Add the card pack format and CIA Part 2 Unit 14".

### Task 3: Round engine

**Files:**
- Create: `src/core/rounds.ts`, `test/rounds.test.ts`

**Interfaces:**
- Consumes: `Pack`, `Card` (Task 2), and `Question`, `Bank` (`types.ts`)
- Produces:
  - `interface CheckResult { topic: string; questionId: string; right: boolean; sure: boolean; at: number }`
  - `interface Study { results: CheckResult[]; shown: string[] }` (built: `shown` replaces `roundsByDay`, because angle cards must not repeat and rounds per day come from `results`)
  - `type Mode = "new" | "angle" | "review"`
  - `interface Round { topic: TopicPack; mode: Mode; cards: Card[]; question: Question | null }`
  - `nextRound(pack: Pack, bank: Bank | null, study: Study, now: number, random?: () => number): Round | null` returns `null` when every topic is done and none is due for review.
  - `finishRound(study: Study, round: Round, result: CheckResult): Study`, plus `emptyStudy()`
  - `topicState(study: Study, topic: string, now: number): "new" | "learning" | "known" | "due" | "weak"`
  - `roundsToday(study: Study, now: number): number`
  - `pickCheck(bank: Bank, topic: string, study: Study, random?): Question | null`
  - `const DAILY_GOAL = 5`

Rules (pin each with a test):
- The last result on a topic decides the next round. Right and unsure, or wrong once, gives mode `"angle"` on the same topic with 2 angle cards not yet shown.
- Wrong twice in a row on a topic makes it `"weak"`, and the next round moves to another topic.
- Right and sure makes it `"known"`. It becomes `"due"` once `now` is at least 3 days later, and then gets a `"review"` round: 2 normal cards and a question.
- Topic order: due first, then the pack order of `new` and `learning` topics. Weak topics come last.
- `pickCheck` prefers a question on that topic never used in `study`. Otherwise it takes the least recently used. It returns `null` if the bank has none for the topic.
- `roundsToday` counts results whose `at` falls on today's local day (copy `dayOf` from Test Prep's `score.ts`).

- [ ] Step 1: Write tests for each rule above, plus Review Focus items 1–3.
- [ ] Step 2: Run them. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run them. Expected: PASS.
- [ ] Step 5: Commit: "Add the round engine: feed, one question, adapt".

### Task 4: Screens

**Files:**
- Create: `src/store.ts` (idb-keyval keys `bank` and `study`, plus `openBackup(text)` using `readBackup`), `src/ui/app.tsx`, `src/ui/feed.css`
- Reuse: `parts.tsx`, `app.css`

Screens, all at a hash route like Test Prep's:
1. **Home**
   - "Today 2 / 5", a streak, and a progress bar per topic (Known / Learning / Weak).
   - The **Start** button.
   - When no bank is loaded: "Open your question file", which accepts Test Prep's backup `.json`.
   - Weak topics list "Study these cards in Flashcard Studio" as plain text. There's no link, because it's a different app.
2. **Feed**
   - Full-height cards with vertical scroll-snap. Swipe up, or use the arrow keys.
   - Each card: the prompt, the choices, and then on a tap the right/wrong colour and `why`.
   - You can't move on until you've answered.
   - It shows "Card 2 of 4".
3. **Check**
   - One bank question: options plus Sure and Unsure, then Submit.
   - Then the right answer and the bank's explanation, and on a miss "You chose B: …".
   - Then one line on what's next ("Another angle on this topic" / "New topic" / "Marked weak").
4. **Done for today:** shown when 5 rounds are done, with the round count and an optional "One more round".

- [ ] Step 1: Build the screens.
- [ ] Step 2: Run `npm run build`. Expected: no type errors.
- [ ] Step 3: In Chrome at 390×844 on `localhost`, with Ed's real backup file:
  - load the bank
  - play 3 rounds, covering right and sure, unsure, and wrong twice
  - confirm each next round follows the rules table
  - confirm "Done for today" appears after 5 rounds
  - save screenshots
  - check Review Focus item 5 in a private window
- [ ] Step 4: Commit: "Add the feed, check and home screens".

### Task 5: Hand over for the iPhone trial

- [ ] Step 1:
  - Update the README: what the pilot is, how to run it, how to open the question file, and that `main` is ChatGPT's v0.3.
  - Run all tests and the build.
- [ ] Step 2: Push the `feed-pilot` branch and open a pull request.
- [ ] Step 3: Ask Ed to approve merging to `main` and switching on GitHub Pages. That puts the pilot at `https://almalkiid.github.io/Study-Studio/`, which he can add to the iPhone home screen.
- [ ] Step 4: After the iPhone check, give Ed the 3-day trial measure:
  - days studied
  - rounds per day
  - first-try check accuracy
  - accuracy on 3-day reviews
  - all compared with plain Test Prep
