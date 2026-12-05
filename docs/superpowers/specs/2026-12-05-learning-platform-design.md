# Study Studio as a universal learning platform: design specification

| | |
|---|---|
| Status | Revision 3, submitted for Ed's review. Revision 2 had an adversarial review: 12 findings, all addressed (§12). **Nothing here is built yet.** |
| Date | 5 December 2026 |
| Branch | `design/learning-platform` |
| Replaces on approval | `docs/vision.md`, `architecture.md`, `adaptive-engine.md`, `integration.md`, `acceptance.md`, `roadmap.md`. They are rewritten in M1 to match this document. |
| Decision log | §5 records every major decision with its alternatives, evidence, trade-offs and the reason chosen. |

## 1. Intent

Study Studio is an open-source learning platform for any subject, used for years by Ed and by other people. It teaches for **understanding**:

- Flashcard Studio owns memory of facts.
- Test Prep Studio owns exam practice.
- The three exchange data through versioned contracts.

**Ed's conditions (5 Dec 2026, binding on this design):**
- Quality over speed. Optimise for long-term educational effectiveness, reliability, flexibility and maintainability.
- Build in the order: knowledge graph → activities inside the stages → hand-built simulators.

Ed's nine conditions, and where each is met:

| # | Condition | Where |
|---|---|---|
| 1 | Local-first, no required accounts or servers; storage, ids, migrations, conflict resolution and portability ready for optional sync and self-hosting | ADR-03, ADR-04, §7.1 |
| 2 | Public open-source app; HOCK-derived content in private packs; public demo content original or licensed; Ed's cards and progress kept privately; assess removing unauthorised public copies | ADR-02, §8 |
| 3 | Engine fully independent of CIA and of any textbook provider | ADR-01, §6.1 |
| 4 | Validate across CIA, statistics, accounting, physics and programming | ADR-13, §9 |
| 5 | Configurable, evidence-informed mastery thresholds; the initial rule is a heuristic, not proof | ADR-08 |
| 6 | Assess FSRS for concept-level review and its split with Flashcard Studio | ADR-09 |
| 7 | Interchangeable AI providers, including local models | ADR-11 |
| 8 | Migration, rollback, backup, accessibility, security, regression and content-validation requirements | §7 |
| 9 | Alternatives, evidence, trade-offs and reasons for every major decision | §5 |

### Goals
- A content model that does not depend on any subject. It is built from concepts, the relations between them, misconceptions, objectives and source anchors.
- An activity engine that new kinds can be added to without redesigning the app.
- Evidence about the learner, kept apart from game progress. It covers understanding, application, memory, confidence and retention.
- A diagnosis of **why** a learner struggles, and a fitting next step.
- Any textbook turned into checked, source-grounded content, with human review.
- Data that people own and can take with them. The design is ready for optional sync and self-hosting.

### Non-goals (this design cycle)
- Running a hosted sync service.
- A free-form content authoring editor. Generated content is reviewed as data.
- Classroom or LMS features.
- Running learners' code on any server.

### Anti-goals (failure even if it works)
- **Game progress shown as mastery.**
- **Any loss or silent reset of saved progress or of Ed's 554 cards.**
- **Content that cannot be traced to a source, or that copies a source word for word.**
- **HOCK or other unlicensed material in the public repository, site or artifacts.**
- **Rewards for volume:** points, leaderboards, streak pressure.
- **An AI grade as the only evidence of mastery.**
- **Any feature that works only for CIA.**

## 2. Starting point (audit of `main` at `37679f4`)

**State:** 38 tests pass and 1 is skipped. There are 17 packs: 55 topics and 554 cards.

**Keep:**
- the pure-core / Preact-UI split, with `random` and `now` injected;
- the look: CSS, scenery and map;
- from `map.ts`: `statusOf`, `pickExam`, `mixed` and `quotas`;
- the test style;
- the 554 cards, privately (§8).

**Blocks universality:**
- **CIA wording in code:**
  - `Study Unit (\d+)` regexes: `map.ts:40`, `app.tsx:133`, `app.tsx:278`, `hock.ts:58/81`;
  - CIA names and weights: `hock.ts:4-18`, `score.ts:33-44`;
  - the "120 min" timing (`app.tsx:432`) and the 750/600 score scale.
- **Map built from the Test Prep bank** (`map.ts:44-68`): without a bank there is no map.
- **Progress keyed by display strings:** topic name (`rounds.ts:53`, `map.ts:95`), `boss:<unit>` and `tower:<section>`.
- **Hard-wired card structure:** 2 explanations, 2 questions, then 2 + 2 from another angle (`pack.ts:34-52`, `rounds.ts:83`).
- **Answers thrown away:** only the final check answer is kept.
- **Unversioned storage:** the `"bank"` and `"study"` keys, with no export.
- **One kind of evidence:** one right-and-sure answer passes a stage.
- **Copied code:** five files are byte copies of Test Prep Studio's core.

**Already public that should not be:**
- HOCK-derived packs in `packs/` on `main` and in 6 commits of history.
- The packs in the diffs of PRs #1–#4.
- The same packs in the deployed Pages bundle and in 17 Actions artifacts.

The repository has 0 forks and 0 stars. See §8.

## 3. Evidence base

The sources were checked on 5 December 2026. Effect sizes come from meta-analyses unless marked otherwise. "UNVERIFIED" means the figure was not confirmed at its source.

| # | Principle | Evidence | Design consequence |
|---|---|---|---|
| E1 | Retrieval practice with feedback | Rowland 2014 *Psych Bull* g = 0.50 (0.73 with feedback); Adesope 2017 *RER*; Dunlosky 2013 *PSPI* "high utility" | Sessions are mostly retrieval attempts, with feedback every time |
| E2 | Feedback matters; failed retrieval without it does little | Rowland 2014; Pan & Rickard 2018 *Psych Bull* (transfer needs elaborated feedback) | Every attempt ends in explanatory feedback; below 50% accuracy, step back to worked examples |
| E3 | Spacing; uniform gaps as good as expanding | Latimier 2021 *EPR* g = 0.74, expanding vs uniform g ≈ 0.03; Cepeda 2008 *Psych Sci* | Re-checks are spaced, with gaps scaled to the target date; no fine-tuned expanding schedule (ADR-09) |
| E4 | Production beats recognition | Rowland 2014 | Production kinds (numeric, cloze, order, explain-back) are weighted above multiple choice |
| E5 | Step-level feedback | VanLehn 2011 *Ed Psych*: step-based d = 0.76, answer-only ≈ 0.31 | Multi-step kinds give feedback per step |
| E6 | Self-explanation in free text | Bisra 2018 *EPR* g = 0.55; multiple-choice self-explanation weakest | An `explain-back` kind; no multiple-choice "explanations" |
| E7 | Worked examples, faded by performance | Kalyuga 2003; Salden 2010 (adaptive fading > fixed) | Example → completion → independent, driven by evidence |
| E8 | Interleave confusable concepts in review | Brunmair & Richter 2019 g ≈ 0.42; blocking better for vocabulary | Reviews mix `contrasts`-related concepts; first exposure is not mixed |
| E9 | Mastery gating over prerequisites | Kulik 1990 *RER* (0.52 UNVERIFIED); KST "outer fringe"; Koedinger KLI 2012 | Prerequisite graph; offer what the learner is ready for; suggest prerequisites |
| E10 | Attempt before instruction | Sinha & Kapur 2021 *RER* g ≈ 0.36; Kornell 2009 | Conceptual and mathematical concepts open with an ungraded attempt |
| E11 | Hypercorrection | Butterfield & Metcalfe 2001 (replicated; no meta-analysis found) | 3-level confidence; confident errors get priority |
| E12 | Refutation of misconceptions | Tippett 2010 (review; conclusions UNVERIFIED) | Tagged misconceptions get refutation feedback |
| E13 | Simulations need guidance | D'Angelo 2014 (SRI): enhanced vs plain g = 0.49, K-12 STEM | Simulators always come with prompts, predictions and feedback |
| E14 | Gamification: helps lightly, can hurt | Sailer & Homner 2020 *EPR* cognitive g = 0.49; Hanus & Fox 2015 (badges and leaderboards lowered exam scores) | Keep the map and stars; no points economy or leaderboards |
| E15 | AI grading of free text is domain-dependent | κ ≈ 0.70 vs human 0.75 (arXiv 2405.02985); QWK 0.92 on reading (2310.18373); near zero on a medical topic (2505.04645) | AI grades are rubric-bound, visible, disputable, calibrated per subject, and never the only evidence |
| E16 | Parsons problems for programming | Ericson, Margulieux & Rick 2017 (Koli Calling): as effective as writing or fixing code, in less time. UNVERIFIED in this review; confirm in M3 | A `parsons` kind (reorder code lines) for programming without running code |

**Avoid:**
- learning styles (Pashler 2008 *PSPI*);
- rereading and highlighting as study modes;
- learner-chosen blocking (Kornell & Bjork 2008);
- unguided discovery;
- leaderboards.

## 4. Prior art audit (Ed's rule 6)

| | |
|---|---|
| Searched | Cloned and read the source of Khan Perseus, Oppia (`core/domain`, diagnostic test page), H5P (drag-text, question-set, branching-scenario), ts-fsrs and OATutor (`src`). `gh search repos` for KST and BKT in TypeScript found none maintained. Our own Test Prep Studio `answer-log.ts` and `plugin/vault-store.ts`. |
| Functions read | Perseus `registerWidget`, `getWidgetScorer`, `scoreSorter`, `versionedWidgetOptions().withMigrationFrom`. Oppia `AnswerGroup.tagged_skill_misconception_id`, `Outcome.missing_prerequisite_skill_id`, `Skill.prerequisite_skill_ids`, `MisconceptionDict.must_be_addressed`, `selectNextTopicIdToTest`, `recordTopicPassed/Failed`. H5P `getXAPIData`, `addResponseToXAPI`, `upgrades.js`. ts-fsrs `next`, `repeat`. OATutor BKT update, `defaultHeuristic`, first-attempt rule in `Problem.js`. TPS `readLogs`, `notIn`, `addAttempts` (per-device append-only logs). |
| Closest existing | The Oppia domain model, with Perseus's widget contract. For sync, our own TPS per-device logs. |
| Reuse unchanged | ~10%: ts-fsrs (MIT, if ADR-09 keeps it); our `statusOf`, `pickExam`, `quotas`, scenery and UI. |
| Adapt | ~60%: designs from Perseus, Oppia, OATutor, the xAPI result shape and TPS per-device logs. |
| Genuinely new | ~30%: source anchors; validation of generated content; the textbook pipeline; the separation of mastery and game; sync-ready ids and merge; migration of existing progress. |
| Why new code | No platform found turns a textbook into content with an LLM and runs local-first on a phone without a server. |

## 5. Architectural decisions

Each record gives the context, the options, the evidence, the choice, its trade-offs, and when to revisit it.

### ADR-01: A subject-independent core with subject profiles
- **Context:** CIA assumptions sit in regexes, names, weights and score scales (§2).
- **Options:**
  - (a) Keep CIA defaults and add switches.
  - (b) A core with no subject knowledge, plus a declarative **subject profile** per package: taxonomy level names; exam blueprint (sections, weights, sizes, pass marks, time); score scale; display rules.
  - (c) Subject plugins with code.
- **Evidence:** both apps already carry the same CIA table twice. Code plugins would run third-party code in a privacy-sensitive app.
- **Choice: (b).**
  - Profiles are data and validated.
  - **Game parameters are in the profile too:**
    - boss, tower and castle sizes and pass marks;
    - the section weights;
    - the first re-check interval;
    - the unit ordering.
  - Today's values become the CIA profile's defaults. The game **logic** is kept, its CIA numbers are not.
  - Importers for vendor formats (the HOCK question PDF parser) move out of the engine into separate optional importer modules. They emit the neutral format, and the engine never imports them.
- **Trade-offs:** some display flexibility is lost compared with code plugins.
- **Revisit:** when a subject needs behaviour a profile cannot express. Then add a sandboxed extension point, not core code.

### ADR-02: Content is separated from code, with public and private packs
- **Context:**
  - The 554 cards are original wording, but derived from HOCK, with HOCK page references.
  - Ed wants HOCK-derived content private, and public demo content original or properly licensed.
- **Options:**
  - (a) Keep the packs bundled.
  - (b) A public repository with no subject content; all content imported.
  - (c) The public repository ships only **licensed demo packs**; private packs are imported from a file or a private location, stored locally and never bundled.
- **Choice: (c).**
  - Each package carries `license`, `attribution` and `distribution: "public" | "private"`.
  - Validation and CI fail on any `private` pack or HOCK reference inside the public build.
  - Ed's CIA packs move to a private repository, `study-studio-content-private`, and to his vault.
  - The app imports them once, and they persist locally.
- **Trade-offs:** CIA no longer opens "out of the box" on a new device. Ed imports his pack file once per device, or later through sync (ADR-04).
- **Revisit:** if a licensed CIA source becomes available.

### ADR-03: Stable identifiers and versioned records
- **Context:** progress is keyed by display strings, so renaming a topic resets it.
- **Options:**
  - (a) Human slugs.
  - (b) Random UUIDv4.
  - (c) **ULIDs** (time-sortable, 128-bit) for records created on a device; **author-assigned** immutable ids for content.
    - Content-hash ids were rejected: they change on edit and would orphan progress.
- **Choice: (c).**
  - Every content object has an immutable `id`, plus a `rev` (content revision).
  - Every user record has a ULID `id`, `deviceId`, `createdAt`, and, for mutable records, a Hybrid Logical Clock stamp.
  - Display names are labels only.
  - A mapping table converts the old string keys once (M1).
- **Trade-offs:** ids are not human-readable, so debugging needs tooling.
- **Revisit:** never for the content of an id. The format may evolve behind `schemaVersion`.

### ADR-04: Local-first, sync-ready storage
- **Context:** Ed requires no mandatory accounts or servers, but future sync and self-hosting must not need a rebuild.
- **Options:**
  - (a) Mutable state in IndexedDB, with sync added later.
  - (b) A CRDT library (Automerge or Yjs) for everything.
  - (c) A database with built-in replication (PouchDB/CouchDB, RxDB).
  - (d) **An append-only event log, per device, with deterministic merge.** This generalises Test Prep Studio's per-device answer logs, where two devices never write the same file.
- **Evidence:**
  - TPS's per-device logs have run across Mac and iPhone through the vault with no conflicts.
  - Our data is almost entirely append-only: attempts, reviews and diagnoses.
  - The few mutable records are small (settings, overrides, imported pack list).
  - CRDT libraries add 100–300 kB and a document model we do not need. CouchDB ties self-hosting to one server product.
- **Choice: (d).**
  - **Event log:**
    - Every change is an immutable event `{id: ULID, deviceId, hlc, type, schemaVersion, payload}`, written to a device-owned segment.
    - State (study record, mastery, game progress) is a **pure projection** of all events.
    - Projections are cached and can always be rebuilt.
  - **Merge:**
    - Events form a union by `id`.
    - Mutable fields use last-writer-wins by HLC, with ties broken by `deviceId`.
    - Deletions are tombstone events.
    - **Order-dependent facts are derived, never stored.** Examples: `firstAttempt` and a stage's first pass.
      - The projection computes them from the total order (HLC, then `deviceId`).
      - Two devices therefore can't both claim a first attempt, whatever order events arrive in.
    - **Clock skew:** a received HLC more than 24 hours ahead of local time is clamped and flagged. Spacing rules use the clamped time.
  - **Snapshots and compaction:**
    - A snapshot holds **events folded to a version vector** (highest HLC per device), not a policy-specific projection.
    - A late event below the frontier invalidates the snapshot, and the projection is rebuilt.
    - Raw events are never deleted while any policy might re-project them. Archives keep them.
    - **Single writer:** only the owning device compacts its own segment.
  - **One storage interface:** `Store` reads and writes events and blobs (content packages). Adapters:
    - IndexedDB (web);
    - vault folder (Obsidian);
    - **later**: any dumb remote, such as a folder, WebDAV, S3-compatible storage or a self-hosted endpoint.
  - **Sync** is then copying segments both ways. No server logic is needed, so self-hosting is any file host.
  - **Optional encryption at rest for remote copies:** a per-user key, never sent to the remote. It is designed now and built with sync.
  - **Durability:**
    - The app installs as a PWA, with a manifest and a service worker for an **offline app shell**.
    - It calls `navigator.storage.persist()` and shows the result.
    - Safari can evict storage for sites not added to the home screen, so the app warns about it and reminds the learner to export every 14 days.
    - Acceptance tests cover starting offline and recovering after eviction from an export.
- **Trade-offs:**
  - Projections must be fast. A cache plus snapshot events every N events solve this.
  - The log grows. Compaction into a snapshot and an archived segment keeps it bounded, never destroying events that are still needed.
- **Revisit:** if collaborative editing of content is ever required (CRDT then).

### ADR-05: The knowledge graph model
- **Choice:** the Oppia model, ported.
  - **`Concept`:** id, rev, title, summary, objective(s), type, worked examples, anchors, misconception ids, difficulty, `supersededBy`.
    - Its type is one of `definition`, `process`, `taxonomy`, `calculation`, `judgement`, `principle` or `skill`, and drives the choice of activity.
  - **`Relation`:** `prerequisite` (cycles rejected), `related` or `contrasts` (cycles allowed), with reason and anchors.
  - **`Misconception`:** id, concept, statement, why it is wrong, refutation, `mustBeAddressed`, anchors.
  - **`Stage`:** a curriculum grouping of concepts. The map is built from stages, not from the bank.
- **Alternatives considered:**
  - (a) Topics only, as today: no prerequisites, no misconceptions.
  - (b) A full ontology (SKOS or OWL): too heavy, and generated content cannot reliably fill it.
- **Evidence:** E9; Oppia's use in production for misconceptions and prerequisites.
- **Trade-off:** every subject's graph needs review (§7.7).
- **Revisit:** if prerequisite errors from generated graphs turn out common in review.

### ADR-06: The activity engine
- **Activity fields:**
  - id, `kind`, `v`, concept ids, difficulty 1–3, prompt, typed options, hints, anchors;
  - misconception tags per distractor, inapplicable misconceptions, `missingPrerequisite`;
  - `transfer: boolean`, true for an application in a new situation;
  - `evidenceClass`: `recognition`, `production`, `explanation` or `application`.
- **Choice:** a registry ported from Perseus. Each kind is an `ActivityDef`:
  - `kind`, major version `v`, `xapiType` and a migration chain;
  - `validateContent` (gate for generated content), `validateInput`, `score → {earned, total, misconceptionIds, steps?}`, `publicView` (answers stripped) and a Preact `render`;
  - accessibility requirements (§7.5).
- **Kinds:**
  - **Version 1:** `explain` (concept card or worked example, with a prediction prompt), `choice` (rationale per option), `order`, `categorize`, `match`, `numeric` (tolerance, units), `cloze`, `scenario` (branching, tagged outcomes), `explain-back` (free text), `parsons` (programming).
  - **M5:** `simulator`.
- **A new kind** needs one registry entry, one renderer and their tests.
- **Alternatives considered:**
  - (a) Embed H5P or Perseus: too heavy, and their runtimes do not fit the phone.
  - (b) One generic "question" type with flags: becomes unmaintainable.
- **Evidence:** E4–E7, E16.

### ADR-07: Simulators are trusted code, configured by data
- **Context:** generated code must never run.
- **Options:**
  - (a) Generated JavaScript in a sandbox.
  - (b) **A reviewed registry of simulator functions, chosen by id**, with bounded parameters, units, a text alternative and expected-behaviour tests.
  - (c) Embed PhET HTML5 simulations (CC BY 4.0) where they fit.
- **Choice: (b) as the core, with (c) allowed only as a linked or embedded resource of a licensed public pack.**
- **First simulators:**
  - attribute sampling, showing the upper deviation limit;
  - a physics motion simulator (physics validation);
  - a confidence-interval simulator (statistics).
- **Evidence:** E13 (simulations help when guided).
- **Trade-off:** adding a simulator needs a developer.

### ADR-08: Mastery is a configurable, evidence-informed heuristic, separate from the game
- **Context:** Ed requires configurable thresholds, and the initial rule must not be presented as validated.
- **Options:**
  - (a) Keep "one right and sure answer".
  - (b) A threshold rule over typed evidence.
  - (c) BKT or a logistic model from day one.
- **Evidence:**
  - E1–E4, E9 and E11.
  - Pelánek 2017 (*UMUAI*): the choice of model depends on context, and BKT parameters need data.
  - The common 0.95 BKT threshold is UNVERIFIED.
- **Choice: (b) now, (c) once there is data.**
  - **A versioned `MasteryPolicy` object:** every threshold is a setting, and each result records `policyVersion`. Its defaults are a **labelled heuristic**:
    - ≥ 3 correct first attempts on **distinct** activities;
    - ≥ 1 of them a transfer item;
    - spanning ≥ 2 sessions, with the last ≥ 3 days after the first;
    - multiple choice counts for at most 1 of the 3;
    - correct with low confidence = 0.5;
    - wrong with high confidence clears "demonstrated" and re-tests within 1 day;
    - a self-graded `explain-back` counts 0.5 and is never enough on its own;
    - an uncalibrated AI grade counts 0.
  - **States:** unexplored → learning → demonstrated → needs review, plus **placed**.
    - **Placed** is inferred by the placement diagnostic. It never shows as demonstrated, and it queues a confirmation check.
    - The app calls the top state "demonstrated", never "mastered".
  - **Evaluation plan:**
    - log everything;
    - offer an **opt-in, anonymised evidence export**, so data from more than one learner can exist without telemetry;
    - **pre-registered criterion:** "demonstrated" must predict first-attempt accuracy on held-out items of ≥ 80%, against ≤ 60% for "learning". This needs n ≥ 200 concept-learner pairs. The thresholds are adjusted until it does;
    - after real use, test whether "demonstrated" predicts later success on held-out items and on Test Prep first attempts;
    - then fit BKT (the OATutor update) or adjust the thresholds;
    - **a policy change re-projects history**, because state is a projection (ADR-04).
- **Game separation:** stars and unlocks keep today's rules permanently (`statusOf`), and the map shows a separate ring for evidence.
- **Trade-off:** two kinds of progress on screen, which needs clear wording.

### ADR-09: Review scheduling and the split with Flashcard Studio
- **Context:** Ed asked whether FSRS fits concept-level review and how to avoid scheduling the same thing twice.
- **What FSRS models:** the memory of **one item reviewed repeatedly**, rated 1–4. A scored outcome can be mapped onto that rating. Its parameters are trained on flashcard review logs (ts-fsrs `next(card, now, grade)`).
- **Why that fits concepts poorly:**
  - Concept checks use **different** items each time, as transfer requires.
  - This breaks FSRS's **same-item assumption**, which is the main objection.
  - They measure understanding and application, not just retrieval.
  - Each of these breaks FSRS's same-item assumption.
  - This review found no published validation of FSRS at concept level. Confirm in M4 before relying on that.
- **What the evidence suggests for spacing:** uniform spacing is as good as expanding spacing (E3). The best gap depends on how long the knowledge must last (Cepeda 2008).
- **Options:**
  - (a) FSRS per concept in Study Studio.
  - (b) Study Studio schedules everything, Flashcard Studio included.
  - (c) **Split by type of knowledge.**
- **Choice: (c).**
  - **Flashcard Studio owns fact memory.** It already runs FSRS on cards. Study Studio exports a concept's recall objectives as Flashcard Studio cards, linked by concept id, and never schedules them.
  - **Study Studio owns understanding re-checks.**
    - **One review queue.**
      - A simple, configurable spacing rule per concept: re-check a "demonstrated" concept at uniform gaps scaled to the learner's target date (default 10–20% of the time remaining, between 3 and 21 days).
      - **Without a target date**, the horizon is 90 days.
      - The game's "due" glow and third star are **derived from this queue**. The CIA profile sets the first re-check at 3 days, so legacy behaviour is identical.
    - **The re-check uses a new item.**
      - If the pool is exhausted, it reuses the item seen longest ago, flagged as a reuse, and asks for more items to be generated.
      - §7.7 requires at least 5 items per concept: 3 for demonstration and 2 for re-checks.
    - A failure moves the concept to "needs review".
    - No FSRS dependency in version 1.
  - **Shared signal, not shared scheduling.**
    - Through the integration contract (ADR-12), Study Studio can read a Flashcard Studio retention summary per concept, and use it only for **diagnosis**: "recall weak, understanding fine → flashcards".
    - Neither app schedules the other's items.
- **Trade-offs:**
  - Concept re-checks are less personalised than an FSRS model would be.
  - Accepted, because no validated concept-level model was found.
- **Revisit:** once real re-check data exists, fit a concept-level model and compare its predictions with the uniform rule.

### ADR-10: Diagnosis and the next-step policy
- **Choice:** deterministic, explainable rules. Each recommendation carries its reason, and the learner can override it or correct the diagnosis.

| Signal | Diagnosis | Response |
|---|---|---|
| Wrong answer matching a tagged misconception | Misconception | Refutation, then a different item testing the same misconception |
| Wrong with high confidence | Confident error | Feedback at once; priority queue; re-test within 1 day |
| Right with low confidence | Possible guess | An independent check on a different item |
| 2 failed independent attempts | Possible missing prerequisite | Offer the prerequisite concept, without locking |
| Recall fails and explain-back passes, or Flashcard Studio retention is low | Forgotten fact | Export or open the concept's flashcards |
| Recall passes, transfer fails | Cannot apply | Scenario or worked example, then reassessment |
| Accuracy under 50% on the concept | Overload | Worked example → completion problems |
| Step error in a multi-step item | Procedural slip at a step | Feedback for that step; a completion problem at that step |

- **Placement for a new subject:** Oppia's diagnostic.
  - Passing a concept passes its prerequisites.
  - Failing one fails everything that depends on it.
  - The next concept tested is the one with the largest min(ancestors, successors).
- **Alternatives considered:**
  - (a) AI diagnosis per answer: opaque, costly, not reproducible.
  - (b) No diagnosis, only another angle, as today.
- **Evidence:** E2, E5, E9, E11, E12; Oppia's diagnostic in production.

### ADR-11: Interchangeable AI providers, including local models
- **Choice:** one `AIProvider` interface:
  - `generate(task, input, jsonSchema) → validated JSON`;
  - capability flags: JSON schema support, context size, cost per token, local or remote.
- **Adapters:**
  - **OpenAI-compatible:** covers OpenRouter, Ollama, LM Studio and llama.cpp server. Local models need no new code.
  - **Anthropic, Gemini, and Codex CLI:** the Codex CLI is for the offline pipeline only.
- **Supporting rules:**
  - Prompts are versioned files.
  - Every output is validated by `validateContent` before use.
  - Provider and model are recorded in each generated object's provenance.
- **Reality of browser calls.** "No new code" for local models is not enough:
  - **CORS:** the local server must allow the app's origin, e.g. `OLLAMA_ORIGINS`.
  - **Mixed content:** plain `http://` LAN addresses are blocked from an `https` page. Only `localhost` is exempt, and inconsistently in Safari. An iPhone cannot reach a Mac's Ollama without an HTTPS tunnel.
  - **Anthropic:** browser calls need the `anthropic-dangerous-direct-browser-access` header.
  - **Obsidian:** the plugin context avoids CORS through Obsidian's `requestUrl`.
  - **What the app does:**
    - every adapter runs a **capability probe** and shows a setup note when a call fails;
    - setup documentation per local server;
    - the M8 gate is tested from iPhone Safari as well as desktop.
- **Never required to study.** AI is used only for:
  - generating content (pipeline);
  - optional explain-back grading (calibrated per subject, E15);
  - an optional tutor (later).
- **Keys:**
  - **session-only by default.** "Remember this key" is an explicit choice with a warning, available only once the app runs on its own origin (ADR-15);
  - stored on the device only, never in exports or logs;
  - calls go only to endpoints the user configured;
  - a cost estimate is shown before any paid call (Ed's spend gate during development).
- **Alternatives considered:**
  - (a) One provider: lock-in, as `architecture.md` assumed.
  - (b) A framework such as LangChain: a large dependency for a simple contract.

### ADR-12: Integration contracts
- **Choice:** the versioned JSON envelope (`schemaVersion`, `exportId`, `producer`, `createdAt`, `records`). Records are keyed by concept id.
- **Exchanges:**
  - **Study Studio → Flashcard Studio:** recall objectives as `#flashcards` Markdown, with a sidecar mapping card to concept; it never touches review schedules.
  - **Flashcard Studio → Study Studio:** optional retention summaries per concept.
  - **Test Prep Studio → Study Studio:** weakness records per topic (first-attempt counts, unsure counts, mapped to concepts) and, optionally, the bank as an assessment source for bosses, towers and the castle.
- **Shared code:** `studio-core` becomes a separate open-source repository, pinned by tag in both apps (M7). Until then, a test asserts the copied files are identical.
- **Alternatives considered:**
  - (a) A shared database: couples release cycles.
  - (b) A monorepo: the apps have separate owners, histories and deploys today. Revisit if maintenance cost shows.

### ADR-13: Validation across five subjects
- **Choice:** the architecture is accepted only when all five run end to end with **no subject-specific code**:

| Subject | Learning demand tested | Source |
|---|---|---|
| CIA Part 2 | Conceptual and judgement; private pack; exam blueprint | Ed's HOCK-derived pack (private, never public) |
| Statistics | Mathematics; numeric with tolerance; simulators | OpenStax *Introductory Statistics* **1st edition** (CC BY 4.0). The 2nd edition is CC BY-NC-SA. |
| Accounting | Procedural; multi-step journal entries; step feedback | OpenStax *Principles of Accounting, Vol. 1* (CC BY-NC-SA 4.0; no CC BY OpenStax accounting book exists). The demo pack is licensed CC BY-NC-SA, separately from the MIT code. |
| Physics | Problem-solving; units; simulation | OpenStax *College Physics* **1st edition** (CC BY 4.0). The 2e is CC BY-NC-SA. |
| Programming | Code reasoning without running code: Parsons, predict-output, trace tables | **Original content** written for the demo, anchored to Python's official documentation. OpenStax *Introduction to Python Programming* is CC BY-NC-SA, so it is not used. |

- Licences were checked on the OpenStax API on 5 Dec 2026.
- **Build check:** at build time, CI re-reads each source's licence and fails on a mismatch.
- **Excluded:** third-party figures inside books carry their own terms and are left out.
- **`NOTICE`:** a `NOTICE` file separates the content licences from the code licence (MIT).

- **Running learners' code** in the browser (for example Pyodide in a Web Worker) is a later, optional extension behind ADR-07's rules. It is not needed for validation.
- **Alternative considered:** validate on CIA only. Rejected: universality would be untested.

### ADR-15: Origin isolation and the shared-origin threat
- **Context (verified 5 Dec 2026):**
  - Study Studio and Test Prep Studio both deploy to `almalkiid.github.io`, so they share one origin and one IndexedDB.
  - Both use idb-keyval's default store and the **same key `"bank"`**. Study Studio's `openQuestionFile` writes it (`store.ts:26`), and Test Prep Studio reads it as its main bank.
  - Any page on any of the owner's Pages projects can read every app's storage.
  - GitHub Pages cannot send CSP headers; only `<meta>` CSP works.
- **Threat model:**
  - Another app on the same origin, or one compromised dependency in any of them, can read or overwrite progress, private packs and stored keys.
  - Cross-app writes can corrupt data with no attack at all, as the `"bank"` collision shows.
- **Options:**
  - (a) Accept it.
  - (b) Namespaced databases on the shared origin.
  - (c) **A custom domain per app** (e.g. `study.<domain>`), giving each app its own origin.
- **Choice:**
  - **(b) now.**
    - Study Studio uses its own database, `createStore("study-studio", …)`.
    - It only reads Test Prep Studio's data, through the integration contract.
  - **(c) before keys can be remembered, before sync (M9), and before inviting other users.**
  - Until (c), AI keys are session-only.
- **Trade-off:** a custom domain costs about USD 10–15 a year and needs DNS setup. Ed's approval is needed when this step is reached.

### ADR-14: Platform and tooling
- **Choice:** keep Preact + Vite + TypeScript (strict) + Vitest.
- **Add:**
  - Playwright for end-to-end tests on phone and desktop viewports;
  - axe-core for accessibility checks;
  - a JSON-schema validator for packages: hand-written validators, or a small library chosen in M1.
- **Alternative considered:** switching to React, as `architecture.md` said. Rejected: Preact already works, is smaller, and the UI is kept.

## 6. Data model summary

### 6.1 Content package (`subject.json`, versioned)
- **`package`:**
  - fields: `id`, `rev`, `schemaVersion`, `title`, `language`, `license`, `attribution`, `distribution`;
  - `profile`: taxonomy labels, exam blueprint, score scale.
- **Content objects:** `sources[]`, `concepts[]`, `relations[]`, `misconceptions[]`, `stages[]`, `activities[]`.
- **`provenance`** on every generated object: provider, model, prompt version, date and reviewer.
- **`SourceAnchor`:**
  - fields: `docId`, page, heading, `quoteHash`, and `quote?`;
  - `quote` is allowed **only** in `private` packages, and is at most 15 words;
  - a status: `verified`, `legacy-unverified` or `stale`.

### 6.2 User data (events, ADR-04)
- **Event types:**
  - `attempt`: xAPI-shaped `result`, plus confidence, hints, step results, misconception ids, mode and `firstAttempt`;
  - `exam`;
  - `override`;
  - `diagnosisCorrection`;
  - `packImported`;
  - `settingChanged`;
  - `snapshot`.
- **Projections:** game progress (stars and unlocks, today's rules), the evidence/mastery state per `policyVersion`, and the review queue.

## 7. Cross-cutting requirements

### 7.1 Migration
- **Migrations happen when data is read:**
  - Events stay stored in their original version and are never rewritten.
  - Numbered, pure **upcasters** turn old event versions into the current shape when they are read. A test covers every step.
  - Content packages migrate the same way (Perseus's migration chain).
- **The old saved data:**
  - Study Studio's own legacy `"study"` key is read once, then left untouched as a fallback.
  - The `"bank"` key belongs to **Test Prep Studio** and is only ever read.
- **Legacy import (once):** the old `"study"` is mapped to events through the string-to-id table.
  - Old check results become `attempt` events marked `legacy`, with sure = high confidence and unsure = low.
  - Each one references its external question as `{source: "tps-bank", bankId, questionId}`.
  - They count only as multiple-choice evidence.
- **Ed's real record:**
  - **M0** ships **Export my progress** first.
  - Ed exports from his iPhone home-screen app.
  - A snapshot test asserts identical stars, passes and due reviews before and after migration.
- **Content migration:**
  - The 554 cards become `explain` and `choice` activities in Ed's private package, with page-only `legacy-unverified` anchors. 44 have no page.
  - M2 and M3 regenerate the CIA content with full anchors; the legacy cards are retired, with their attempts kept.

### 7.2 Rollback
- **Before every migration**, the app writes a full backup automatically. It keeps the last 3 backups.
  - These are a convenience: they live in the same storage they protect.
  - **Before a major migration**, the app also asks the learner to download an external backup.
- **Restore** is available under Settings → **Restore previous version**.
  - A restore creates a **new `deviceId`** and is applied as a merge, so it never forks a segment other devices have already copied.
- **Forward compatibility:**
  - Older builds ignore unknown event types and minor versions.
  - Only a **major** version newer than the app opens read-only. It is never overwritten.
- **Release rollback** means redeploying the previous Pages build.
  - Data stays compatible because events are never rewritten and minor changes are ignored by older builds.
  - Major schema versions ship only when no rollback is expected.

### 7.3 Backup and portability
- **Export everything** into one file: the event log, imported packages and settings. API keys are excluded.
- **Import with preview:** the app checks the file, merges it with the deterministic merge, and reports duplicates.
- **Format:** documented and versioned, so it can be read without the app.

### 7.4 Security
- **Content safety:**
  - no `eval`, `new Function` or generated code;
  - all content is rendered as text or sanitised limited Markdown;
  - a strict Content Security Policy.
- **Imports:**
  - every file is schema-validated with size limits before use;
  - files are rejected on unknown major versions;
  - privacy flags are checked.
- **Keys:** device-only and never exported; session-only by default (ADR-11, ADR-15).
- **Shared origin:** see ADR-15.
- **Dependencies:**
  - a lockfile and `npm audit` in CI;
  - every new dependency needs a reason.
- **Public build guard:** CI fails if a `private` package or listed private terms appear in the build output.

### 7.5 Accessibility
- **Standard:** WCAG 2.2 AA.
- **Interaction:**
  - every activity is fully usable by keyboard and by tap;
  - drag interactions have a non-drag alternative;
  - focus order is logical;
  - screen-reader labels are tested.
- **Display:**
  - colour contrast checked in both themes;
  - reduced motion is respected;
  - text scales to 200%;
  - simulators have a text alternative.
- **Testing:**
  - axe-core runs in CI on every screen. It catches only some issues.
  - Manual scripts with VoiceOver (iOS and macOS) and TalkBack run for every new activity kind.
  - WCAG 2.5.7 (dragging movements) and 2.5.8 (target size, minimum 24 by 24 px) are checked explicitly.

### 7.6 Regression
- **Golden records:** real-record snapshots (Ed's, private, run locally) and synthetic records (public).
- **Packages:** one public fixture package per subject.
- **Ports:** the tests ported with `statusOf`, `pickExam` and `quotas` must keep passing.
- **End to end:** Playwright flows for map → stage → activity → feedback → map, and for export and import.

### 7.7 Educational-content validation
Every package must pass all of these before release:
1. **Schema and references:** schema, references and bounds are valid.
2. **Answer keys:** every key is consistent.
3. **Graph:** no prerequisite cycles.
4. **Anchors:** every claim is anchored.
5. **Copying:** no 7-gram copied from the source.
6. **Answer giveaway:** the longest choice is right between 20% and 40% of the time, so length does not give the answer away.
7. **Misconception coverage:** every `mustBeAddressed` misconception is covered by at least one activity, or listed as inapplicable.
8. **Phone limits:** length limits for the phone.
9. **Fact-check:** a blind fact-check by a second model on 100% of items, with 0 WRONG allowed and AMBIGUOUS fixed.
   - Agreement between models is a **filter, not proof**.
   - People review every flagged item plus the sample in #10.
10. **Human review:** a reviewed sample of at least 10% per unit or chapter, recorded in provenance.
11. **Licence:** licence and distribution metadata are present.

The tooling formalises the pipeline from the 470-card run on 5 Dec 2026.
- That run found 0 copied cards, and 0 wrong by a model's blind check: a model's judgement, not human-verified.
- The run logs were kept only in a temporary folder. M2 re-runs the pipeline and commits its report as evidence.

### 7.8 Privacy
- No analytics or tracking.
- The only data-sharing feature is the **opt-in** anonymised evidence export (ADR-08). The learner sees its contents before sharing.
- Nothing leaves the device except calls the user configures: AI calls, and sync later.

## 8. HOCK content: separation and assessment of removing public copies

**Where it is public today:**
- the `packs/` folder on `main` and 6 commits of history;
- the diffs of PRs #1–#4;
- the live Pages site bundle;
- 17 Actions artifacts.

The repository has 0 forks and 0 stars. External caches (search engines, archive sites) cannot be controlled.

**Steps.** Each destructive step needs Ed's explicit approval at the time.

1. **Copy privately first.** Copy all packs and the full git history into a new **private** repository, `study-studio-content-private`, and into the vault. This is verified before anything is removed.
0. **Gate before anything else:** Ed's iPhone progress is exported, then restored and checked on a second device.
2. **New public build without CIA.**
   - It imports packs in the **legacy pack format**, so M0 does not wait for M1's schema.
   - The site shows the licensed demo subject until a pack is imported.
3. **Delete the 17 Actions artifacts** through the API.
4. **History.** Two ways to clear it:
   - (a) Rewrite history with `git filter-repo` to drop `packs/` and HOCK references, then force-push. PR refs (`refs/pull/*`) on GitHub keep the old diffs visible; removing them needs a GitHub Support request.
   - (b) **Recommended: a fresh repository with the same name.**
     1. **Unpublish Pages** on the old repository, and confirm the old site returns 404.
     2. Rename the old repository to `Study-Studio-archive` and make it private. On paid plans, Pages on private repositories stays public, so unpublishing comes first.
     3. Create a new public `Study-Studio` from the cleaned history.
   - **Why the same name:**
     - The site URL and its origin stay the same, so the home-screen app keeps working.
     - Its saved data stays reachable, protected by the export gate as well.
     - The repository has 0 forks and 0 stars to lose.
   - **Trade-off:** the PR discussion history, which stays in the private archive.
5. **Verify afterwards:**
   - a search of the new repository, its history and its deployed bundle for HOCK terms and card text finds nothing;
   - an old raw URL returns 404.

## 9. Roadmap

Each milestone must pass its gate before the next starts. There are no dates.

| M | Delivers | Exit gate |
|---|---|---|
| **M0 Content separation** | Export of current progress (first); namespaced storage (ADR-15); §8 steps 0–2 (and 3–5 once approved); private content repository | Ed's export restored on a second device. Packs and progress private and restorable. The public build contains no HOCK material (CI guard). Study Studio no longer writes Test Prep Studio's `"bank"`. |
| **M1 Foundation** | Subject profile (with game parameters); package schema v1 and validators; event store (ULID/HLC, upcasters, projections, merge, snapshots, backup, restore, rollback); offline shell and `persist()`; activity registry (`explain`, `choice`); **bank-as-assessment-source interface**, so the map can stay bank-ordered for CIA; legacy migration; old docs rewritten | All 554 cards migrate into the private package. Ed's exported record migrates with identical stars, passes and due reviews, **on the same node set and order**. Merge tests pass: two devices, out-of-order and late events, clock skew, restore-as-merge. Offline start and rollback tested. The app plays as before. |
| **M2 Knowledge graph** | Concepts, relations and misconceptions via the pipeline (steps: extract → propose → validate → human review screen); graph view (visual and list); prerequisite suggestions; placement diagnostic | No cycles. Anchors verified. Ed reviews one CIA unit; the others are sampled. Diagnostic tests use synthetic learners. |
| **M3 Activity engine** | `order`, `categorize`, `match`, `numeric`, `cloze`, `scenario`, `explain-back` (self-graded), `parsons`; 3-level confidence; hints; step feedback | Per kind: scorer, validator, renderer, migration and accessibility tests. CIA activities pass §7.7. |
| **M4 Evidence and diagnosis** | `MasteryPolicy` (ADR-08); ADR-10 policy; evidence ring beside the stars; refutations; ADR-09 re-check spacing; FSRS concept-level check (literature confirmation) | Policy tests for every ADR-10 row. Stars unchanged on golden records. Every recommendation shows its reason. |
| **M5 Simulators** | Simulator registry; sampling, motion and confidence-interval simulators | Bounded inputs, text alternatives, expected-behaviour tests, reviewer sign-off |
| **M6 Five subjects** | Pipeline as one tool; in-app package import; statistics, accounting, physics and programming public demo packs | All five run end to end with no subject-specific code; each pack passes §7.7 |
| **M7 Studios** | `studio-core` repository; Flashcard export and retention summary; Test Prep weakness import; Obsidian plugin with the vault Store | Contract round-trip tests. Plugin works on Mac and iPhone. No duplicate scheduling. |
| **M8 AI providers** | `AIProvider` adapters (OpenAI-compatible incl. local, Anthropic, Gemini); in-app generation with the user's key; optional calibrated explain-back grading | Agreement with human grading measured per subject before enabling. Costs shown up front. Local model tested via Ollama. |
| **M9 Optional sync** | Remote `Store` adapters (folder / WebDAV / S3-compatible); encryption for remote copies | Two devices converge after offline edits. No app rebuild needed. |
| **M10 Planner** | "I have N minutes" across the three studios | Respects time and overrides, and explains its choices. **Pilot:** learners using Study Studio vs time-matched reading, on held-out items. This keeps the old A14 gate. |

## 10. Left to the builder
- File layout inside the core and `studio-core`.
- The visual design of each activity, within the existing design language.
- Snapshot frequency and the thresholds for compacting the log.

## 11. Open questions for Ed
None blocking. These need his approval when reached:
- the history-clearing method in §8 step 4 (recommended: a fresh repository with the same name);
- each destructive step at the time it runs;
- a custom domain for origin isolation (ADR-15), before keys are remembered, sync or other users;
- the CC BY-NC-SA licence on the accounting demo pack. It is non-commercial, which matters if Study Studio is ever sold.

## 12. Adversarial review of revision 2 (5 Dec 2026) and resolutions

| # | Finding | Resolution |
|---|---|---|
| 1 | Three of the four OpenStax licences were wrong | Verified on the OpenStax API. Editions pinned to CC BY ones; programming content is original; licence check in CI; `NOTICE` (ADR-13) |
| 2 | Both apps share one origin, and Study Studio writes Test Prep Studio's `"bank"` | Verified in code. ADR-15: namespaced store now, custom domain later, session-only keys |
| 3 | The M1 "identical stars" gate conflicted with the map leaving the bank | Bank-as-assessment-source interface moved into M1; external question references; same node set and order |
| 4 | Snapshots, `firstAttempt`, restore, clock skew and compaction would break the merge | Version-vector event snapshots; derived order facts; restore as merge with a new `deviceId`; skew clamp; single-writer compaction |
| 5 | "Immutable events" contradicted "migrations"; rollback contradicted read-only mode | Upcasters at read time; forward compatibility for minor versions; external backup before a major migration |
| 6 | No offline shell, and storage could be evicted | PWA shell, `persist()`, eviction warning, export reminders, tests |
| 7 | Gaps in the HOCK removal steps (Pages on private repos, iPhone URL, M0 depending on M1) | Export gate first; unpublish before archiving; same-name repository; legacy-format import in M0 |
| 8 | Mastery rules referenced missing fields; conflict with placement | `transfer` and `evidenceClass` fields; self-grade weight 0.5; a `placed` state |
| 9 | Two schedules; no rule without a target date; small item pools | One queue that the game "due" derives from; 90-day default horizon; pool-exhaustion rule; at least 5 items per concept |
| 10 | Game rules stayed CIA-shaped | Game parameters moved into the subject profile |
| 11 | Local-model claims overstated | CORS, mixed-content and Anthropic notes; capability probe; iPhone test in the M8 gate |
| 12 | Unverified claims; no data to evaluate the mastery rule | Opt-in evidence export with a pre-registered criterion; claims qualified; models a filter; manual assistive-technology tests; FSRS wording corrected; no content-hash ids |
