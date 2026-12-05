# Architecture

## Proposed stack
React, strict TypeScript, Vite, React Flow or equivalent, PDF.js, IndexedDB with migrations, schema validation (Zod or equivalent), Vitest, Playwright. Pin versions during implementation. Static GitHub Pages deployment with repository-relative paths. No mandatory backend. Verify provider CORS individually; a user-controlled proxy may be necessary. Never embed secrets in public bundles; session-only keys by default, disclose browser exposure and redact logs. AI opt-in, selected excerpts only. Offline demo without AI.

## Boundaries
UI: library, source viewer, map, mission player, evidence panel, settings, progress. Domain: anchors, graph validation, mastery evidence, templates, recommendation policy. Application: import, generation, attempts, interchange. Infrastructure: extraction worker, storage, provider adapters, validation, backups; telemetry off by default.

## Data model
Opaque UUIDs, UTC timestamps, schemaVersion. SourceDocument(id,title,fingerprint,extractionVersion); SourceAnchor(id,sourceId,pageIndex,textStart,textEnd,excerptHash); Concept(id,title,summary,anchorIds,taxonomyPath,revision); Edge(fromId,toId,kind: prerequisite|related,rationale); Lesson(id,conceptId,revision,template,sourceAnchorIds,payload); Attempt(id,lessonId,conceptId,activityId,variantId,answer,grade,hintsUsed,feedback,createdAt); MasterySnapshot(conceptId,status,evidenceIds,policyVersion); ExportRecord(id,target,entityIds,createdAt).
Prerequisite edges point toward dependent; reject cycles; related edges may cycle. Source revisions invalidate stale anchors and prompt review; preserve historical evidence. Derive mastery reproducibly from immutable attempts. Atomic attempt transactions. Versioned JSON backups with validation, preview and explicit merge/replace. Source deletion previews dependencies.

## AI pipeline
Extract locally, segment by heading/page, generate structured graph from bounded excerpts, validate anchors and graph, obtain approval, generate lessons from approved excerpts. Validate payload, citations and values; cache by content hash, provider/model and prompt version. Treat source content as untrusted data. Sanitize text; no eval, executable HTML or arbitrary formulas. Simulations use reviewed deterministic functions and bounded inputs. Flag unsupported evidence; never fabricate citations. Visible timeouts, cancellation, retry limits, token budgets and errors. Cached lessons work offline.

## Quality
Unit tests for extraction, graph, grading, policy, migrations, exports; integration tests for malformed provider responses and citations; browser tests for import, learning, reload, restore, export. CI lint/typecheck/test/build; deploy passing main only. Keyboard access, visible focus, non-color status, reduced motion, responsive layouts and textual alternatives.
