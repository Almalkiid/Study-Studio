# Integration specifications

Independent applications; proposed contracts, not existing support. Verify actual companion source before implementation.

## Interchange
User-initiated files initially; browser origin storage and Obsidian vault access are separate. Versioned UTF-8 JSON envelope: schemaVersion (1), exportId, producer, createdAt, records. Record: recordId,type,conceptId,taxonomyPath,optional sourceReference,revision,provenance,payload. Validate types and reject unsupported major versions; preview, deduplicate by ID/content hash, preserve unknown optional fields where feasible. No secrets or full textbooks.

## Flashcard Studio
Export approved Markdown with #flashcards and basic Question::Answer or multiline ? syntax. Atomic recall objectives; avoid delimiter collisions and test parser round-trip. Sidecar maps generated identifiers to concept IDs. No FSRS comments for new cards; never overwrite schedules. User imports into vault. Future authorized adapter may read review-log summaries; retention separate from comprehension.

## Test Prep Studio
Import topic first-attempt counts, accuracy, unsure counts and optional approved mistake tags. Preserve real-bank versus AI provenance and first-attempt denominators. Weakness record: topicId,attemptedCount,correctCount,unsureCount,observedAt,optional misconception hypothesis. Map taxonomy to approved concepts; ambiguous mapping requires confirmation. Export reassessment requests with concept IDs and novel-item constraints, not proprietary questions by default. Test Prep retains authority over selection/scoring. Repeated answers are not independent mastery evidence.

## Future orchestrator
Authorized snapshots inform time-bounded recommendations from comprehension gaps, recall due and exam coverage. No unvalidated composite percentage. Show freshness/missing data; approve cross-app writes. Contract tests across repos before automatic sync.
