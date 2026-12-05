# Study Studio as a universal learning platform: design

Status: draft for Ed's approval. Nothing here is built yet.

## 1. Intent

Study Studio should become a learning platform that Ed and other people use for years, for any subject. It is not only a CIA exam tool. It teaches for **understanding**. Flashcard Studio handles memory and Test Prep Studio handles exam practice; the three keep separate roles and share data through versioned files.

Ed's instruction (5 Dec 2026, forwarded from ChatGPT and adopted): put quality over speed. Optimise for how well people learn, long-term architecture, extensibility, reliability and user experience, not for delivering sooner or avoiding AI cost. Treat the three options as one sequence: **B (knowledge graph), then A (activities in the stages), then C (hand-built simulators)**. Do not start major work until this design and its plan are approved.

### Goals
- A content model that does not depend on any one subject. It is built from concepts, the links between them, common misconceptions, learning objectives and the exact source passage for each claim.
- An engine to which new activity types can be added without redesigning the app.
- A record of what the learner can do, kept apart from the game:
  - understanding
  - memory
  - applying ideas to new cases
  - how sure they were
  - whether it holds days later
- A diagnosis of **why** an answer was wrong, and the right next step for that reason.
- Turning any textbook into checked, source-grounded content, with a person reviewing it.
- Versioned data exchange with Flashcard Studio and Test Prep Studio.
- AI from more than one provider, optional local models, offline use, and data people can take with them.

### Non-goals (for now)
- Accounts, servers or cloud sync. See decision D1.
- An editor for writing content by hand. Content is generated, then reviewed as data.
- An LMS or classroom tools: teachers, groups, leaderboards.

### Anti-goals (it fails if it does these, even when it works)
- **Game progress counted as mastery.** Stars must never be read as understanding.
- **Lost progress:** existing saved progress or the 554 cards are lost or silently reset.
- **Ungrounded content:** content that cannot be traced to a source passage, or that copies the source word for word.
- **Rewards for volume:** points, leaderboards, streak pressure (Hanus & Fox 2015 found these lowered exam scores).
- **AI as judge:** an AI grade decides mastery on its own.

## 2. Where we start (audit, 5 Dec 2026)

The full audit was done read-only on `main` at `37679f4`; 38 tests pass and 1 is skipped.

### Worth keeping
- The pure-core / Preact-UI split, with `random` and `now` injected.
- The look: CSS, scenery and map.
- From `map.ts`:
  - `statusOf` unlock and stars;
  - `pickExam`, `mixed` and `quotas` (least-used questions, weighted by section);
  - the boss, tower and castle exams.
- The test style.
- The 554 cards, as content to migrate.

### What blocks universality
- **CIA strings in the code:**
  - `Study Unit (\d+)` regexes: `map.ts:40`, `app.tsx:133`, `app.tsx:278`, `hock.ts:58/81`.
  - CIA names and weights: `hock.ts:4-18`, `score.ts:33-44`.
  - "120 min" (`app.tsx:432`) and the 750/600 score scale.
- **Map tied to the bank:** the map is built only from the Test Prep bank (`map.ts:44-68`), so without a bank there is no map.
- **Progress keyed by display names:**
  - results by topic name (`rounds.ts:53`, `map.ts:95`);
  - exams by `boss:<unit string>` and `tower:<section name>`.
- **Hard-wired card structure:** 2 explanations, 2 questions, then 2 + 2 from another angle (`pack.ts:34-52`, `rounds.ts:83`).
- **Answers thrown away:** only the final check answer is kept; answers to feed cards are not.
- **Unversioned storage:** two unversioned keys, `"bank"` and `"study"`, with no backup or export.
- **One way to pass:** one right-and-sure answer passes a stage. That is the only kind of evidence.
- **Copied code:** `types.ts`, `session.ts`, `hock.ts`, `score.ts` and `pick.ts` are byte copies of Test Prep Studio, and Test Prep Studio has since moved on.

### Missing against our own docs
- Import and source anchors (A02).
- The concept graph (A04).
- Compare, sequence and simulator activities (A05).
- Hints and prerequisites (A06).
- A mastery model with transfer (A07).
- Backup (A08, A13).
- Opt-in AI (A09, A10).
- The Flashcard and Test Prep data contracts.

## 3. Evidence behind the learning design

These sources were checked on 5 Dec 2026. Effect sizes come from meta-analyses unless marked otherwise.

| # | Rule | Evidence |
|---|---|---|
| 1 | Most of each session is trying to recall, with feedback | Rowland 2014, g = 0.50 (0.73 with feedback); Adesope 2017; Dunlosky 2013 rates practice testing "high utility" |
| 2 | Always give explanatory feedback; when accuracy is under 50%, step back to worked examples | Rowland 2014; Pan & Rickard 2018 (transfer needs elaborated feedback) |
| 3 | Space reviews; even gaps are as good as growing ones | Latimier 2021, g = 0.74 spaced, expanding no better; Cepeda 2008 |
| 4 | Ask learners to produce answers, not only recognise them | Rowland 2014 |
| 5 | Give feedback on each step of a multi-step problem | VanLehn 2011: step-based tutors d = 0.76, answer-only about 0.31 |
| 6 | Ask for self-explanation as free text, not multiple choice | Bisra 2018, g = 0.55; multiple-choice self-explanation was weakest |
| 7 | Worked example, then completion, then independent, faded by performance | Kalyuga 2003; Salden 2010 (adaptive fading beat fixed) |
| 8 | Mix confusable concepts in review, but not on first exposure | Brunmair & Richter 2019, g ≈ 0.42; blocking was better for vocabulary |
| 9 | Gate on mastery over a prerequisite graph | Kulik 1990; Knowledge Space Theory "outer fringe"; Koedinger KLI 2012 |
| 10 | A short attempt before teaching for conceptual and mathematical topics, then full teaching | Sinha & Kapur 2021, g ≈ 0.36; Kornell 2009 |

Weaker but sensible:
- **Confidence ratings, with priority for confident errors** (hypercorrection: Butterfield & Metcalfe 2001).
- **Refutation text for tagged misconceptions** (Tippett 2010).
- **Light gamification tied to mastery** (Sailer & Homner 2020: cognitive g = 0.49).
- **Simulations with prompts and feedback** (D'Angelo 2014: enhanced simulations beat plain ones, g = 0.49; studied in K-12 STEM only).

Avoid:
- learning styles (Pashler 2008);
- rereading and highlighting as a study mode;
- letting the learner's sense of fluency choose blocked practice (Kornell & Bjork 2008);
- discovery without teaching afterwards.

AI grading of free text: agreement with human graders varies by field, from kappa about 0.7–0.9 down to near zero in a medical study. It is used only with a rubric, shown to the learner, open to dispute, and never as the only evidence of mastery.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| B | Knowledge graph first: concepts, relations, misconceptions | Slower to show new activities; every subject's graph needs review | **First.** Everything else hangs off concept IDs. |
| A | Typed activities inside the existing stages | Fast to see, but built on topic names it would need rework | **Second.** Built on the graph, not before it. |
| C | Hand-built simulators and scenarios for hard concepts | Best quality, low coverage | **Third**, through the same activity registry. |
| — | Adopt a standard: IMS QTI 3.0 | Heavy XML that assumes an LMS | Rejected. |
| — | Adopt a platform: Perseus, Oppia or H5P runtimes | React monorepo, Python server, jQuery/PHP | Rejected as runtimes; their designs are copied (§5). |

## 5. Prior art (rule-6 audit)

| | |
|---|---|
| Searched | Cloned and read the source of Khan Perseus, Oppia (`core/domain`, diagnostic test), H5P (drag-text, question-set, branching-scenario), ts-fsrs and OATutor. `gh search repos` for KST and BKT in TypeScript found none maintained. |
| Found | Perseus `widget-registry.ts`, `score-sorter.ts`, `versioned-widget-options.ts`. Oppia `state_domain.py` (AnswerGroup `tagged_skill_misconception_id`, Outcome `missing_prerequisite_skill_id`), `skill_domain.py` (Misconception, `prerequisite_skill_ids`), `diagnostic-test-topic-tracker.model.ts`. H5P `getXAPIData` / `addResponseToXAPI`. ts-fsrs `next()`. OATutor `BKT-brain.js`, `defaultHeuristic.js`. |
| Closest existing | Oppia's domain model (skills, misconceptions, prerequisites, diagnostic) together with Perseus's widget contract. |
| Reuse unchanged | About 10%: **ts-fsrs** (MIT) as a dependency for review timing. Our own `statusOf`, `pickExam`, `quotas`, scenery and UI. |
| Adapt | About 60%: copy the designs of Perseus (registry, scorer/validator split, answer-free public view, migration chain), Oppia (misconception tags, missing-prerequisite remediation, the roughly 80-line diagnostic), OATutor (BKT update, first-attempt-only rule, selection heuristic) and the xAPI result shape. |
| Genuinely new | About 30%: source anchors with quote hashes; validation of LLM-generated content; the textbook pipeline; mastery kept separate from game progress; migration of existing progress. |
| Why new code is unavoidable | None of these platforms turns a textbook into content with an LLM, or runs local-first on a phone without a server. |

## 6. Decisions

**D1. Local-first, no accounts.** This is my call, pending Ed's answer.
- All data lives on the device: IndexedDB on the web, notes in the vault in Obsidian.
- Sharing means sharing a subject file.
- Progress moves between devices by exporting and importing it.
- Accounts with cloud sync would mean running a server and holding other people's data; that can be added later behind the storage interface (D8) without changing the core.

**D2. A subject is a versioned package.**
- `subject.json` holds the subject, its taxonomy labels, concepts, relations, misconceptions, sources and activities. The taxonomy labels replace the hard-coded "Study Unit N": for example CIA uses Section / Unit / Topic, and a statistics book uses Part / Chapter / Section.
- Each object has its own `schemaVersion`, as Oppia does.
- Packs load from bundled files or from a file the user opens. The CIA content ships bundled.

**D3. The core data model.** It is copied from Oppia, Perseus, OATutor and xAPI; see §5.
- **`Concept`:**
  - fields: id, title, summary, worked examples, objective, source anchors, misconception ids, difficulty;
  - `supersededBy` for retired concepts.
- **`Relation`:**
  - `prerequisite`: cycles are rejected;
  - `related` and `contrasts`: cycles are allowed;
  - optional reason and source.
- **`Misconception`:**
  - fields: id, concept, statement, why it is wrong, refutation feedback, `mustBeAddressed`, sources.
- **`SourceAnchor`:**
  - fields: document id, page, heading, a short quote (at most 15 words) and its hash;
  - a source revision marks dependent anchors stale.
- **`Activity`:**
  - a discriminated union, with `kind` and a major version `v`;
  - fields: concept ids, difficulty 1–3, prompt, typed options, hints, sources, and `transfer: boolean`;
  - distractor → misconception tags, inapplicable misconceptions, and `missingPrerequisite` remediation.
- **`ActivityDef` registry entry:**
  - `kind`, `v`, `xapiType` and the migration chain;
  - `validateContent` (the gate for generated content), `validateInput` ("ready to check"), `score → {earned, total, misconceptionIds}`, `publicView` (answers stripped) and `render`.
- **`Attempt`** (append-only, shaped like xAPI `result`):
  - activity id and version, time, response, score `{raw, max, scaled}`, success, duration;
  - hints used, confidence (low / medium / high), `firstAttempt`;
  - misconception ids, mode (`learn`, `review`, `diagnostic`, `exam`).
- **`MasteryState`** per concept: derived from attempts, never stored as truth. See D6.

**D4. Activity kinds.**
- **Version 1:**
  - `explain`: a concept card or worked example, with a prediction prompt;
  - `choice`, with a rationale per choice;
  - `order`, `categorize`, `match` (compare), `numeric`, `cloze`;
  - `scenario`: a branching graph whose outcomes are tagged;
  - `simulator`: a reviewed function id from a code registry, with bounded variables, units and a text alternative. It never runs generated code. The first one is attribute sampling, with the upper deviation limit shown;
  - `explain-back`: free text. In version 1 the learner grades it against a model answer and rubric. AI grading is an optional adapter (D9).
- Every kind:
  - works by keyboard and by tap, with a non-drag alternative;
  - has hints, feedback per answer and a source reference.
- A new kind needs a registry entry and a renderer, nothing else.

**D5. The map stays and is fed by the graph.**
- **Structure:** worlds, areas and stages come from the subject's taxonomy, not the bank. A stage is a group of concepts (today's topic).
- **Fallback order:** the path follows the curriculum order. The prerequisite graph drives suggestions, not hard locks.
- **Bank:** bosses, towers and the castle still use a question bank when there is one, through an interface that serves questions by concept. Without a bank, they use transfer activities.
- **Stars and unlocks:** they keep today's rules and stay *game progress*. Each stage also shows a separate **mastery ring**.

**D6. The mastery model is separate from the game.**
- **Evidence per concept, from attempts:**
  - **understanding:** explain-back, self-explanation and worked-step attempts;
  - **application:** transfer items;
  - **memory:** review timing by ts-fsrs, on `{stability, difficulty, due}` per concept;
  - **confidence calibration**;
  - **retention:** success after a delay.
- **Default rule, version 1.** Inferred from the evidence; every threshold is configurable and versioned as `policyVersion`. A concept is **demonstrated** when:
  - it has at least 3 correct first attempts on **distinct** activities;
  - at least 1 of them is a transfer item;
  - they span at least 2 sessions, the last at least 3 days after the first;
  - multiple choice counts for at most 1 of the 3;
  - an unconfirmed AI grade counts for none.
- **Confidence:**
  - correct but low confidence counts as half;
  - wrong with high confidence clears "demonstrated", shows the refutation, and re-tests within 1 day.
- **States:** unexplored → learning → demonstrated → needs review.
- **Later model:** BKT (OATutor's update) is added only once real attempt data exists to tune it.

**D7. Diagnosis and the next-step policy.** This is deterministic and explainable: each recommendation says why.

| Signal | Diagnosis | Response |
|---|---|---|
| Wrong answer that matches a tagged misconception | Misconception | Refutation text, then a different item testing the same misconception |
| Wrong with high confidence | Confident error | Show feedback at once, add to the priority queue, re-test within 1 day |
| Right with low confidence | Possible guess | An independent check on a different item |
| 2 failed independent attempts | Possible missing prerequisite | Offer the prerequisite concept (Oppia's `missingPrerequisite`), without locking |
| Recall item failed, explain-back passed | Forgotten fact | Suggest the Flashcard Studio export for that concept |
| Recall passed, transfer failed | Can't apply it | Scenario or worked example, then reassessment |
| Accuracy under 50% on a concept | Overloaded | Step back to a worked example and completion problems |

- The learner can correct a diagnosis ("I misread it").
- New-subject placement uses Oppia's diagnostic:
  - Passing a concept passes its prerequisites.
  - Failing one fails everything that depends on it.
  - The next concept tested is the one that settles the most others.

**D8. Storage.**
- A `Store` interface with two implementations: IndexedDB for the web, the vault for Obsidian.
- Versioned records, numbered migrations and a backup export / import file.
- **Migration of existing progress:**
  - a mapping table turns the old topic, unit and section strings into concept and stage ids;
  - it is tested against Ed's real saved record before release;
  - stars and passes must be identical after migration (a snapshot test);
  - a backup is written automatically before the first migration.

**D9. AI providers.**
- An adapter interface `generate(prompt, schema) → typed JSON`. Version 1 has the OpenRouter and Codex CLI adapters, plus a local-model adapter interface.
- The app never needs AI to study. AI is used for:
  - generating content (offline);
  - optional free-text grading;
  - an optional tutor (later).
- Every paid call goes through Ed's spend approval during development. For users, it goes through their own key, with the cost shown up front.

**D10. The textbook pipeline.** It formalises the one that produced 470 cards with 0 errors.
1. Extract the pages locally, keeping page numbers.
2. Propose a concept graph from bounded excerpts.
3. Validate it: no prerequisite cycles; every concept anchored.
4. **A person reviews** the graph in a review screen: accept, edit or reject each concept and relation.
5. Generate activities per approved concept, choosing the kind by the concept's type:
   - process → order;
   - taxonomy → categorize;
   - look-alike pair → match;
   - calculation → numeric or simulator;
   - judgement → scenario.
6. Run `validateContent`, check for 7-gram copying, run the blind fact-check by a second model, and check the answer-length giveaway rate.
7. A person spot-reviews a sample.

It runs as a command-line tool first (as now), then in the app with the user's own key (a later milestone).

**D11. Integration contracts.**
- **Interchange:** the versioned JSON envelope from `docs/integration.md`.
- **To Flashcard Studio:** concept recall objectives, written as `#flashcards` Markdown, never overwriting review schedules.
- **From Test Prep Studio:** per-topic weakness records (first-attempt counts, unsure counts), which feed the policy.
- **Shared code:** the code copied from Test Prep Studio moves into one shared package (`studio-core`) used by both apps, so the copies stop drifting.

**D12. Proving it works for any subject.** The architecture is accepted only after it runs three different subjects end to end:
- CIA Part 2: conceptual;
- OpenStax *Introductory Statistics*: mathematical, CC BY;
- OpenStax *Principles of Accounting*: procedural.
  - Its licence is CC BY-NC-SA, fine for testing; it is not shipped.

## 7. Roadmap

Each milestone must pass its exit gate before the next starts. There are no dates.

| M | Delivers | Exit gate (measurable) |
|---|---|---|
| **M1 Foundation** | `studio-core` package; content schema v1 with validators; activity registry (`explain`, `choice`); versioned Store and migrations; backup export / import; the 554 cards migrated to Concept + Activity | All 554 cards migrate and validate. Ed's real saved record migrates with identical stars, passes and due reviews (snapshot test). The app looks and plays as before. |
| **M2 Knowledge graph** | Concept, Relation and Misconception for CIA Units 1–17 via the pipeline (steps 1–4); graph review screen; a graph view (visual and list); prerequisite suggestions; placement diagnostic | No cycles. Every concept anchored. Ed has reviewed one unit's graph and the rest are sampled. Diagnostic tests use synthetic learners. |
| **M3 Activity engine** | `order`, `categorize`, `match`, `numeric`, `cloze`, `scenario`, `explain-back` (self-graded); confidence in 3 levels; hints; activities generated for CIA | Each kind has scorer, validator and renderer tests, and a keyboard / tap alternative. Generated activities pass content checks with under 1% wrong in a blind fact-check. |
| **M4 Mastery & diagnosis** | Attempt log; mastery model (D6); diagnosis and next-step policy (D7); mastery ring beside the stars; misconception refutations | Policy tests cover every row of the D7 table. Stars are unchanged for old records. The recommendation is shown with its reason. |
| **M5 Simulators & hand-built** (C) | Simulator registry; attribute sampling with the upper limit; 2–3 more for the hardest CIA concepts (e.g. risk scoring) | Each simulator has bounded inputs, a text alternative, a reviewer sign-off and illustrative labelling. |
| **M6 Any textbook** | Pipeline steps 1–7 as one tool; subject import in the app; statistics and accounting subjects built | All three subjects play end to end with no subject-specific code. |
| **M7 Studios** | Flashcard Studio export; Test Prep weakness import; Study Studio Obsidian plugin (vault Store) | Contract round-trip tests. The plugin works on Mac and iPhone. |
| **M8 AI adapters** | In-app generation with the user's key; optional AI grading (calibrated per subject); optional tutor | AI agrees with human grading on a sample before it is switched on. A cost is shown before each call. |
| **M9 Study planner** | "I have 30 minutes": a plan across the three studios | Respects the time limit and the learner's override, and explains each choice. |

### Testing at every milestone
- **Kinds of tests:** unit tests (core), integration (store and migrations, pipeline), end to end (Playwright on a phone viewport), regression (snapshot of a real record), accessibility (axe, keyboard paths) and content validation (schema, anchors, copying, fact-check).
- **Security:**
  - no generated code is executed;
  - keys never leave the device;
  - imported files are validated before use.

## 8. Calls made after the builder check (mine; Ed can override)

- **Ids are migrated once.**
  - M1 gives every stage, boss, tower and the castle a stable opaque id, and maps Ed's progress onto those ids.
  - Concepts do not exist until M2, which creates them under the existing stages. Game progress never moves again.
  - Mastery starts on concepts in M4.
- **Anchors on migrated cards.**
  - The 554 migrated cards keep page-only anchors. 44 have no page at all.
  - Those anchors are labelled `legacy-unverified`, as `acceptance.md` A03 allows.
  - New content must carry full anchors. M2 and M3 regenerate the CIA content with full anchors, and the legacy cards are retired after that.
- **Due reviews and stars keep the 3-day rule permanently.** They are game progress. ts-fsrs drives only the mastery side, so stars on old records never change.
- **Past results become legacy evidence.**
  - Old check results become `Attempt`s marked `legacy`, with sure = high confidence and unsure = low.
  - They count as multiple-choice evidence: at most 1 of the 3 needed. Nobody starts at zero, and nobody is "demonstrated" by old answers alone.
- **Ed's real record.**
  - Ed's real record is the home-screen app on his iPhone.
  - M1 ships **Export my progress** first. Ed exports, and the snapshot test runs on that file.
- **This spec replaces** `architecture.md`, `roadmap.md` and `acceptance.md`. M1 rewrites them to match, keeping the A-numbered gates that still apply, including the A14 pilot.
- **`studio-core` moves to M7.**
  - It becomes a separate repository, pinned by tag as a git dependency of both apps.
  - Until then the five copied files stay identical. A test compares them to Test Prep Studio's.
- **AI budget: subscriptions only.**
  - Generation runs on the Codex subscription (Sol), and the second-model fact-check uses Claude subagents, both at $0.
  - Any OpenRouter or paid call is quoted to Ed first, with a ceiling.

## 9. Left to the builder
- File layout inside `studio-core`.
- The exact UI of each activity, within the existing design language.
- Library choices: none planned beyond ts-fsrs, and Playwright for tests.

## 10. Open for Ed
- **D1 local-first.** Confirm it, or choose accounts with sync.
- **HOCK content in a public app.**
  - The repository and website are public, and the 554 HOCK-based cards are already live.
  - Shipping source quotes would add HOCK's own words.
  - My recommendation: public content stores only page, heading and a hash, and quotes stay in the local review step. The other options are a private CIA subject file that you open yourself, or making the site private.
