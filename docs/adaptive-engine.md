# Adaptive learning engine

Select the next useful activity and format using an explainable deterministic policy. AI adapts content, not final mastery decisions.

## Templates
Explain: grounded explanation, worked example, prediction and transfer prompt.
Compare: dimensions, distinctions and novel classification.
Sequence: arrange steps and explain dependencies, with keyboard alternative.
Classify: assign cases with explanation.
Scenario: branching decisions, grounded feedback, explicit assumptions.
Simulator: approved function ID, bounded variables, units, expected behavior, textual alternative. No arbitrary code.
MVP: explain, compare, sequence and one reviewed simulator. Each has objective, anchors, feedback, novel transfer check.

## State
Unexplored → learning → demonstrated → needs review. Completion alone never establishes mastery. Initial configurable heuristic: two correct unassisted distinct variants, including one transfer item, no unresolved conflicting evidence. Later failed independent check may trigger needs review. Not validated psychometrics. AI-scored free text provisional; record rubric, rationale and user correction. Unknown evidence is not failure. Retention scheduling belongs to Flashcard Studio.

## Policy
1. Respect chosen topic, time and override.
2. Offer missing prerequisites when struggling; no hard lock.
3. Prioritize unresolved errors, unlearned prerequisites, then eligible concepts; stable tie-breakers.
4. Wrong: hint then alternate representation or example; retry distinct variant. Two failed independent attempts trigger prerequisite check or optional tutor.
5. Correct but unsure: independent check; correct confident: advance if threshold met.
6. Suspected recall failure: suggest flashcard; application failure: scenario and reassessment. Learner can correct error classification.
7. Stop at time boundary; persist and explain next recommendation.

## Output contract
JSON schemaVersion, conceptId, objective, templateKind, sourceAnchorIds, typed payload, rubric, hintSequence, transferVariant, uncertainty flags. Validate references, bounds and answer keys. Regenerate or review missing anchors and unsupported claims. No mastery based on model confidence alone. Seeded fixtures and policy tests; evaluate held-out variants against time-matched baseline.
