# Concept pictures (Unit 3 pilot) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Explanation cards can carry a diagram, drawn by the app from a small description in the pack. Review rounds turn a seen diagram into a "What goes in the blank?" question. Unit 3's cards get their diagrams in Ed's private pack.

**Architecture:**
- `src/core/picture.ts` defines the shapes and validates a picture. `checkPack` calls it.
- `src/core/rounds.ts` builds the synthetic blank question in review rounds.
- `src/ui/picture.tsx` draws each shape as SVG.
- Content is written in the private repository only, then merged into the combined pack on Drive.

**Tech Stack:** Preact, TypeScript (strict), Vitest, Vite. Content work runs on Node scripts outside the public repo.

**Spec:** `docs/superpowers/specs/2026-12-12-concept-pictures-design.md` (approved by Ed, 12 Dec 2026)

## Global Constraints

- No raw SVG, HTML or markup from the pack. Pictures are `{ shape, labels }` only.
- A pack with no pictures opens exactly as today, and every existing test stays green.
- The saved progress format does not change. A picture question records only its card id in `study.shown`.
- No card text, labels or HOCK wording goes into the public repo or build. Test fixtures use made-up labels. `node scripts/check-public.mjs dist` must print "Public build is clean".
- Phone first: legible at 375 px wide, label text at least 14 px, using the app's existing CSS colour variables.
- Pictures only where the idea has a shape. No decorative pictures.
- Branch `design/concept-pictures`, which sits on `m0-release-b` (PR #8). Commits are authored `Almalkiid <almalkiid1617@gmail.com>`, with no AI attribution lines.

**Deferred:** a "decision branch" shape (if X → Y, else Z), suggested by Gemini Neon. Add it if Unit 3 needs it, or after the pilot.

## Review Focus

1. **A label long enough to wrap.** At 28 characters on a 375 px screen, the text must stay inside its box. → Task 3 browser check, using a 28-character label in every shape.
2. **A topic whose only pictured card is a split (2 labels).** There aren't enough options for 3 choices, so the round must fall back to today's 2 questions. → Task 2 test `falls back when fewer than 3 options`.
3. **An old pack, or a card whose `picture` is malformed (missing labels, a number instead of text).** `readPackFile` must answer in plain words, not crash. → Task 1 tests.
4. **A pack file that sets `blank`.** It must be refused, because only the app sets it. → Task 1 test.
5. **Review of a topic whose pictured cards were never shown.** There must be no picture question, so nothing is tested before it was taught. → Task 2 test.

---

### Task 1: Picture model and validation

**Files:**
- Create: `src/core/picture.ts`, `test/picture.test.ts`
- Modify: `src/core/pack.ts` (Card fields, `isCard`, `checkPack`), `test/pack.test.ts`

**Interfaces:**
- Produces:
  - `type Shape = "split" | "flow" | "cycle" | "timeline" | "join" | "layers" | "matrix"`
  - `interface Picture { shape: Shape; labels: string[]; decoys?: string[] }`. `decoys` holds 2–4 plausible wrong labels for the blank question. They are never drawn.
  - `const SHAPES: Record<Shape, { min: number; max: number }>`
  - `const LABEL_MAX = 28`
  - `checkPicture(id: string, p: unknown): string[]`
  - `blankable(p: Picture): number[]`
  - `Card.picture?: Picture`
  - `Card.blank?: number` (set by the app only)

Label counts, with label order meaning:

| Shape | Count | Order |
|---|---|---|
| split | 2 | left, right |
| flow | 2–5 | in order |
| cycle | 3–5 | in order |
| timeline | 3 | before, the point, after |
| join | 3–5 | the parts, then the result last |
| layers | 2–4 | bottom first |
| matrix | 6 | x-axis, y-axis, then the cells top-left, top-right, bottom-left, bottom-right. Each axis label must state its direction with "→", e.g. "Impact: low → high". |

`blankable` returns every index except matrix indices 0 and 1.

- [ ] **Step 1: Write failing tests** in `test/picture.test.ts`:
  - `checkPicture("c1", { shape: "split", labels: ["Left", "Right"] })` → `[]`
  - an unknown shape → `["c1: picture shape \"oval\" is not one of split, flow, cycle, timeline, join, layers, matrix"]`
  - a wrong count → `["c1: a timeline picture needs 3 labels"]`; for ranges, `"needs 2 to 5 labels"`
  - a label of 29 characters → `["c1: picture label is over 28 characters"]`
  - labels that aren't all strings with non-space text → `["c1: picture labels must be words"]`
  - a matrix axis without "→" → `["c1: a matrix axis label must show its direction with →"]`
  - decoys: fewer than 2 or more than 4, over 28 characters, or equal to one of the labels → `["c1: picture decoys must be 2 to 4 new labels of up to 28 characters"]`
  - `blankable` of a matrix → `[2, 3, 4, 5]`; of a flow with 4 labels → `[0, 1, 2, 3]`

  In `test/pack.test.ts`:
  - `checkPack` passes a valid pack where one card has a picture.
  - It reports a bad picture with the message above.
  - It reports `"c1: blank is set by the app, not the pack"` when a card has `blank`.
  - `readPackFile` of a card with `"picture": 5` returns `{ problem: … }` and doesn't throw.
- [ ] **Step 2:** Run `npx vitest run test/picture.test.ts test/pack.test.ts`. Expected: FAIL, because the module is missing.
- [ ] **Step 3:** Implement `picture.ts`. Add `picture?`/`blank?` to `Card`. Have `checkPack` push `...checkPicture(c.id, c.picture)` when `picture !== undefined`, plus the blank rule. `isCard` stays as is: a malformed picture must reach `checkPack`, not be reported as "not a study pack".
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass, with the same 2 skipped as before.
- [ ] **Step 5:** Commit: `"Cards can carry a picture: a shape and its labels"`.

### Task 2: Picture question in review rounds

**Files:**
- Modify: `src/core/rounds.ts` (`cardsFor`, `stageRound`, `nextRound`), `test/rounds.test.ts`

**Interfaces:**
- Consumes: `Picture`, `blankable` (Task 1).
- Produces:
  - `pictureCard(topic: TopicPack, others: TopicPack[], study: Study, random: Random): Card | null`, exported.
  - `stageRound(topic, bank, study, now, random?, others: TopicPack[] = [])`, where the new last parameter is the other topics of the same unit.
  - `nextRound` passes the same-unit topics from `pack`.

The synthetic card:
- `id: "pic:" + source.id`, `kind: "pick"`, `prompt: "What goes in the blank?"`
- `picture: source.picture`, `blank: i`
- `choices`: the 3 options shuffled with `random`, and `answer` is the hidden label's index among them
- `why: source.prompt`

Where it comes from and its options (revised after the Codex and Gemini Neon reviews, 12 Dec):
- **Seen marker:** `finishRound` also records `"picseen:"+id` for every pictured explain card in the round. Without it, text read before the picture existed would count as having seen the picture.
- **Teach before test:** in review mode, if the topic has a pictured explain card with no `"picseen:"` marker, the round is `[that card, q1]`, so the picture is taught first. Otherwise it is `[q1, pictureCard ?? q2]`.
- **Source:** the candidates are the topic's pictured explain cards that have a `"picseen:"` marker. They are ordered by when `"pic:"+id` was last shown (never counts as oldest), then by pack order. **Try each in turn** and use the first one that yields 3 options. Return `null` only when none does.
- **Blank:** `i` is chosen with `random` from `blankable(picture)`. Counts in `shown` aren't used, because a restore keeps one copy of each id.
- **Wrong options:** never a label that is visible on the picture. Use the picture's own `decoys` first, then labels in the **same position** of same-shape pictures in `topic` and `others`, in pack order, deduplicated and excluding the answer. Take the first 2.

- [ ] **Step 1: Write failing tests** with a fixture topic that has made-up labels:
  - `review replaces the second question with a picture question`: `shown` has `picseen:e1`. Expect id `pic:e1`, kind `pick`, 3 choices, `choices[answer]` equal to `labels[blank]`, and `page` copied from e1.
  - `no visible label is offered as a wrong answer`: none of the 2 wrong choices is in `picture.labels`.
  - `teaches an unseen picture first`: e1 is in `shown` but has no `picseen:e1` → the round is `[e1, q1]`.
  - `finishRound records the picture as seen`: the result's `shown` has `picseen:e1` after a round containing e1.
  - `falls back when fewer than 3 options`: the only seen picture is a split with no decoys and no others → 2 questions.
  - `an unusable picture does not block a usable one`: the oldest candidate has no options, a newer one has decoys → the newer one is used.
  - `never blanks a matrix axis`: across 20 random seeds, `blank` is ≥ 2 for a matrix.
  - `new and angle rounds are unchanged`: the existing tests still pass.
- [ ] **Step 2:** Run `npx vitest run test/rounds.test.ts`. Expected: FAIL, because `pictureCard` isn't exported.
- [ ] **Step 3:** Implement as specified above. `cardsFor` gains `others` and `random` parameters.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `"Review rounds ask you to fill the blank in a picture you have seen"`.

### Task 3: Drawing the pictures

**Files:**
- Create: `src/ui/picture.tsx`
- Modify:
  - `src/ui/app.tsx`: `FeedCard` renders `<Picture>` after the prompt when `card.picture` is set. The `stageRound` call passes the same-unit topics from `pack.topics`.
  - `src/ui/feed.css`: picture styles

**Interfaces:**
- Consumes: `Picture`, `Card.blank`.
- Produces: `Picture({ picture, blank, reveal }: { picture: Picture; blank?: number; reveal?: boolean }): JSX.Element`.
  - It draws an inline `<svg aria-hidden="true">` with `viewBox` width 296, so 15-unit text renders at 15 px or more on a 375 px phone.
  - It has no event handlers and no animation.
  - With `reveal`, which `FeedCard` passes once the question is answered, the blank shows the right label, highlighted.

Layout per shape:

| Shape | Layout |
|---|---|
| split | two boxes side by side with "vs" between |
| flow | boxes stacked top to bottom with arrows |
| cycle | boxes on a circle with arrows, going clockwise (3–5) |
| timeline | the centre marker (label 1) on its own row, with label 0 below-left and label 2 below-right, each with an arrow pointing away from the centre |
| join | 2 parts in a row, or 3–4 parts in a 2×2 grid, with "+" marks, then an arrow down to the full-width result box |
| layers | full-width boxes stacked, the bottom one first |
| matrix | a 2×2 grid, with the x-axis label below and the y-axis label rotated on the left |

- **Labels:** text wraps to at most 2 lines per box (word wrap) at 15 units. A box never gets narrower than 128 units.
- **The blank:** a dashed box showing "?".
- **Screen readers:** a visually hidden `<ul>` lists the labels, with "blank" in place of the hidden one.

- [ ] **Step 1:** Make a scratch fixture pack, outside the repo, with made-up 28-character labels, one explanation card per shape and one topic set up for review.
- [ ] **Step 2: Browser check** (Playwright, using the cached chromium-headless-shell, at 375×812 and at 1280):
  - each shape, at its maximum label count, renders with no text outside its box (check the `getBBox` of each `text` inside its `rect`);
  - the rendered label font size is at least 14 px at 375 wide (`getBoundingClientRect().height` of one line);
  - a 5-step flow plus 3 choices fits on the card without overlapping anything;
  - after answering, the blank shows the right label;
  - no page errors;
  - the picture question shows the dashed "?" box and its 3 choices.
  - Save screenshots for Ed.
  - Expected: all checks true.
- [ ] **Step 3:** Run `npx vitest run`, `npm run build` and `node scripts/check-public.mjs dist`. Expected: all pass, ending with "Public build is clean".
- [ ] **Step 4:** Commit: `"Draw card pictures: split, flow, cycle, timeline, join, layers and matrix"`.

### Task 4: Unit 3 pictures (private content)

**Files (private only, never in this repo):**
- Clone `Almalkiid/study-studio-content-private` to the scratchpad.
- Create there: `pictures/unit-03.json`, a map from card id to Picture, and `scripts/merge-pictures.mjs`.
- Modify there: `packs/cia-part-2-unit-03.json` and `cia-part-2.pack.json`.
- Source: `/Volumes/SSD-1TB/3. Work/Professional Development/CIA/Part 2 - Practice of Internal Auditing/Section A - Engagement Planning/Unit 03 - Assessing Key Risks and Controls During Planning/HOCK Unit 03 - Assessing Key Risks and Controls During Planning.pdf`, read locally.

**Interfaces:**
- Consumes: the Task 1 rules. Validation runs through `readPackFile` from this repo's `src/core/pack.ts`.

- [ ] **Step 1:** List Unit 3's 20 explanation cards, including angle cards. For each, decide the shape or "none", with a one-line reason. "None" is right when the idea has no sequence, contrast, parts, cycle, layers or 2×2.
- [ ] **Step 2:** Write each label from the card's own words, and 2–4 plausible `decoys` per picture: wrong in a way a candidate might confuse, never absurd. Check each picture against the card text and against its HOCK page, read from the PDF at `card.page`. A picture may not add a claim that isn't on the card.
- [ ] **Step 3:** `merge-pictures.mjs` writes `picture` onto the cards by id and rebuilds `cia-part-2.pack.json`. It refuses an unknown id. Run it, then verify: `readPackFile` accepts the combined pack (55 topics, 554 cards), and the count of pictured cards matches the map.
- [ ] **Step 4:** Write the review list for Ed, `pictures/unit-03-review.md`: card prompt, shape, labels, HOCK page, and the reason for each "none". Commit and push the private repo. Copy the combined pack to `~/Google Drive/My Drive/4. Projects/Study Studio/` and confirm it's byte-identical with `cmp`.

### Task 5: Ship and Ed's iPhone check

- [ ] **Step 1:** Push `design/concept-pictures`. Open the PR into `main` once PR #8 is merged; until then, open it into `m0-release-b`. The PR text tells Ed:
  - re-open the pack from Drive once;
  - play a Unit 3 stage to see the pictures;
  - review a known Unit 3 stage to get a blank question.
- [ ] **Step 2:** After Ed merges: the Publish run is green, including the guard.
- [ ] **Step 3:** Ed checks on the iPhone and decides whether to carry on to the other 16 units.
