# Concept pictures: design

Date: 12 Dec 2026. Status: written after Ed approved the approach; awaiting his approval of this doc.

## Intent

Ed wants concepts to stick so he remembers them and passes CIA Part 2. The exam asks him to apply ideas to scenarios, so the pictures must show how an idea works, not decorate it.

Evidence behind the choice (checked 12 Dec 2026 by Claude, Codex and a web search):
- Words plus an explanatory picture beat words alone (Mayer, multimedia principle, median d ≈ 1.35).
- Decorative pictures hurt retention and transfer (coherence principle; seductive details).
- Vivid keyword-mnemonic scenes win at once but fade within two days unless re-tested (Wang & Thomas 1992–95).
- Repeated testing improves retention and transfer to new questions (Butler 2010).

## Goals

- A picture on every concept card whose idea has a real shape: a sequence, a contrast, parts that combine, a cycle, layers or a 2×2. Expected: about 120–150 of the 220 explanation cards.
- Each picture later comes back as a question: one label is hidden and Ed picks what belongs there.
- Pilot first: Unit 3 only (assessing key risks and controls, 50 cards). Ed checks it on his iPhone before the other units are drawn.

## Non-goals

- No picture for concepts without structure. A forced diagram can suggest structure that isn't there.
- No AI-generated images and no paid tools in this work. Memory scenes for a few stubborn terms may come later, priced separately.
- No icons per topic.

## Anti-goals (a failure even if it works)

- Pictures that are decoration, or that add words not on the card.
- A picture whose labels contradict the card's text.
- Any picture or card text reaching the public repository or site.
- Any change to Ed's saved progress.

## Constraints

- Pictures live only in Ed's private pack file, never in the public app. Release B's public-build guard (`scripts/check-public.mjs`) fails the build if the site contains the word HOCK or a card id, or if git tracks a pack file. The picture templates are app code with no card text, so they pass it. Test fixtures must use made-up labels.
- Pack files are untrusted input: no raw SVG, HTML or scripts from the pack.
- The pack format stays backward compatible: a pack with no pictures opens exactly as today.
- The app's look stays as it is: same colours, fonts and card style.
- Phone first: readable at 375 px wide, labels at least 14 px.

## Approaches considered

| | How | Trade-off | Verdict |
|---|---|---|---|
| A. Diagram templates | The pack holds a small description, such as `{ shape: "timeline", labels: [...] }`. The app draws it with a few built-in templates. | Safe, because no markup comes from the file. Tiny files, one consistent style. Hiding a label for the question is automatic. Limited to the template shapes. | **Chosen** |
| B. Free SVG per card | Each card carries its own drawn SVG, cleaned before display. | Any shape is possible. But it needs an SVG cleaner (security risk), files are bigger, the style drifts, and the question needs label metadata as well. | Rejected |
| C. Generated images | An image model draws each concept. | Costs money, labels are often misspelled, can't be checked or edited as text, and conflicts with "explain, don't decorate". | Rejected |

## Design

**Pack format.** A card may carry an optional `picture`:

```json
"picture": { "shape": "timeline", "labels": ["Before the point", "The point", "After the point"] }
```

- **Shapes (first set):**
  - `split`: two sides, A versus B
  - `flow`: 2–5 steps in order
  - `cycle`: 3–6 steps that loop
  - `timeline`: a span before and after a point
  - `join`: 2–4 parts that make a result
  - `layers`: a foundation and what rests on it, 2–4 levels
  - `matrix`: 2×2, two axes plus four cells
- **Rules for each shape:** it fixes how many labels it needs and how long they can be (proposed: at most 28 characters each).
- **Validation:** `checkPack` rejects an unknown shape, a wrong label count or a label that is too long, with a plain-words problem like today's.

**Display.** On an explanation card, the picture sits between the prompt and the buttons. It is drawn by the app as SVG from the template, using the app's colours. It has no animation and no tap targets. Screen readers get the labels as a list.

**Picture question.** It is shown only in the feed, never on the map or in exams.
- **When:** in a review round (today: 2 question cards from the topic, no explanation, then the bank check), the second question card is replaced by a picture question.
- **Which card:** a pictured explanation card of that topic whose id is already in `study.shown`, choosing the one shown longest ago. If the topic has none, the round stays as it is today.
- **How it's built:** at round time the app makes a synthetic `pick` card. Its prompt is "What goes in the blank?", it carries the picture with one label blanked, and its "why" is the explanation card's prompt. There is no new card kind in the pack format. *(Claude's call: this reuses the feed's existing pick-card screen and grading.)*
- **Choices:** 3 options, the blanked label plus 2 others.
  - Distractors come first from the other labels of the same picture, so the contrast itself is tested, then from same-shape pictures in the same unit.
  - Only content labels are blanked, never matrix axis names.
  - *(Claude's call.)*
- **Results:** recorded exactly as the feed's other question cards are today: the card id goes into `study.shown` and nothing else. No new result type, so the saved progress format does not change. *(Answered by the code: `Study.results` holds only the bank check; feed cards record their ids only.)*

**Making the pictures.**
- Claude writes each `picture` from the card's text and checks every label against the card and the source page.
- Unit 3 goes first. The pack is updated in the private repository and on Drive. Ed opens it on his iPhone and decides whether to carry on.
- A review list for Ed shows each card, the picture's labels and the source page, so he can reject any.

## Left to the builder

- The exact geometry of each template, and how labels wrap.
- The test list, covering at least: validation of each shape; a no-picture pack still passes; blanking and choice building; drawing each template at 375 px; and the guard still passing on the public build.
