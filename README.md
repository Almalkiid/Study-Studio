# Study Studio

**Explore. Understand. Master.**

Study Studio transforms learning sources into adaptive, source-grounded micro-lessons, interactive exercises and knowledge maps. It complements [Flashcard Studio](https://github.com/Almalkiid/flashcard-studio) (retention) and [Test Prep Studio](https://github.com/Almalkiid/test-prep-studio) (assessment).

**Status:** v0.3 source-to-lesson prototype; verification pending.

## Run locally
Requires Node.js 22. Run `npm install`, `npm test`, `npm run dev` (or `npm run build` then `npm run preview`).

The demo includes four original risk-management concepts, alternate explanations, twelve practice variants, an illustrative simulator and browser-local progress. Two distinct unassisted correct answers including a transfer item establish demonstrated understanding; later errors reopen the concept. This heuristic is not validated psychometrics. The subject library includes audit and physics demos. Import Markdown or plain text for a local source preview, or import a validated schemaVersion 1 lesson JSON (see examples/physics.json) for playable lessons. Imported lesson modules and per-subject progress are stored locally; source previews are temporary. PDF import extracts selectable text locally (25 MB, 500 pages, one million extracted characters maximum; no OCR). Select one source section (first 12,000 characters), optionally enter an OpenAI API key and JSON-mode model, generate a draft, verify its content and exact source quotations, then approve it. API keys are kept in session memory, not local storage. Provider charges and browser CORS limitations may apply. Exact quotations are not proof of factual correctness. Generated activities currently use multiple choice; arbitrary simulations, editable graph, backups, cross-app integration and public deployment remain outstanding. The initial prototype uses TypeScript and native DOM rather than React to minimize dependencies; reconsider the UI framework before expanding. CI runs unit tests and a build; browser smoke tests are still needed.

## Specifications
- [Product vision](docs/vision.md)
- [Architecture](docs/architecture.md)
- [Adaptive learning engine](docs/adaptive-engine.md)
- [Integration contracts](docs/integration.md)
- [Development roadmap](docs/roadmap.md)
- [MVP acceptance criteria](docs/acceptance.md)
- [Agent instructions](AGENTS.md)

License: MIT. User-uploaded educational content remains subject to its original rights.
