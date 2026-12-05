# Study Studio

**Explore. Understand. Master.**

Study Studio transforms learning sources into adaptive, source-grounded micro-lessons, interactive exercises and knowledge maps. It complements [Flashcard Studio](https://github.com/Almalkiid/flashcard-studio) (retention) and [Test Prep Studio](https://github.com/Almalkiid/test-prep-studio) (assessment).

**Status:** feed pilot (v0.4) on CIA Part 2 Unit 14, for a 3-day trial. The earlier v0.3 prototype (concept map, PDF import and AI lessons) stays on `main` until this pilot is merged.

## How it works
One round takes about 2 minutes:

1. **Learn:** a new topic opens with a guess (a quick question before you are taught, which helps that point stick), then 2 short explanation cards, then 1 more card that asks you something (myth or fact, pick one, spot the gap, what would you do). Each answer shows a 2-line why.
2. **Check:** 1 exam question from your own question bank, answered as Sure or Unsure.
3. **Adapt:** right and sure moves to a new topic. It comes back after 3 days as a review: 2 question cards, no explanation. Unsure or wrong gives 1 new explanation and 1 question card on the same topic, then a different exam question. Wrong twice marks the topic weak.

A daily goal of 5 rounds ends with "Done for today", so it never becomes endless scrolling.

The check questions come from a Test Prep Studio question file (.json) that you open once. No question bank or book is stored in this repository. The Unit 14 cards in `packs/` are original wording, with their facts checked against the study text.

## Run locally
Requires Node.js 22. Run `npm install`, then `npm test`, then `npm run dev`. `BANK_FILE=<question file> npm test` also checks that every card topic matches the bank.

## Specifications
- [Product vision](docs/vision.md)
- [Architecture](docs/architecture.md)
- [Adaptive learning engine](docs/adaptive-engine.md)
- [Integration contracts](docs/integration.md)
- [Development roadmap](docs/roadmap.md)
- [MVP acceptance criteria](docs/acceptance.md)
- [Agent instructions](AGENTS.md)

License: MIT. User-uploaded educational content remains subject to its original rights.
