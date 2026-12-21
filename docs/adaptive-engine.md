# Adaptive learning and retention

## Decisions

The learner requested spaced repetition inside Study Studio. This revises the initial design's division of responsibilities. Flashcard Studio owns its own card histories. Study Studio schedules its own check questions and does not edit another application's schedules. A concept is identified by its course, unit and topic. A memory item adds the question ID. Switching between questions must never extend the memory interval of an untested question.

The implementation uses [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 5.4.2, deterministic intervals, 90% requested retention and no short-term learning steps. Lessons already supply immediate remedial work. The app replays the event history after load, restore and sync. Incorrect answers map to Again, correct unsure answers to Hard and correct confident answers to Good. A challenge miss counts as Again. A challenge success has no confidence choice and cannot substitute for a check. Retired question IDs do not create scheduled reviews. No FSRS state is exchanged with Flashcard Studio.

## How the next recommendation is chosen

1. Confident mistakes, other misses and unsure answers trigger another explanation and a fresh check where available. After two misses the learner gets two worked examples. A weak unpassed stage can wait while a sibling in the unit is attempted. It must still be passed to complete the unit.
2. For overdue questions, review the earliest scheduled question within a concept. When several concepts have due questions, lower estimated recall ranks first.
3. Offer another question after 24 hours to gather independent evidence. If a memory item is also due, handle that first. A concept with only one eligible item cannot offer this independent check.
4. Continue with an available new topic or challenge. Preserve curriculum order to break ties. The learner can start another concept from the evidence panel or Test Prep report. Started concepts stay available for review outside the sequential path.
5. Starter courses have selected prerequisite links. Uploaded books and private courses only use links created by the learner. A recommendation can point to an earlier concept without locking the learner out.

## Voluntary learning plan

The game map preserves its sequence. The plan can suggest a lesson ahead of the map. Each step shows its reason. Start any suggested lesson to recompute its live question and schedule.

- **Balanced** prioritizes unresolved checks and scheduled retrieval. It can insert a foundation for a new or repeatedly missed topic. A scheduled question keeps its place. **Catch up** excludes untouched topics unless they need attention or support another topic. **New topics** limits the list to untried lessons.
- The graph only includes matching lesson and question pairs. It searches the full chain of prerequisites, prioritizing repeated misses and ignoring confident passes awaiting delayed evidence. Edits are replayed in timestamp and event ID order. When concurrent links would create a cycle, one link is shown as a conflict and left out of the graph.
- For the 60 built-in checks, hand-assigned levels distinguish core reasoning, application and more challenging combinations. Start with application, reduce difficulty after a miss or uncertainty, then favour a stretch after a confident pass. Prefer untried checks before reused ones. A due FSRS question takes precedence. Imported banks have no assumed item difficulty. Three recent uncertain or wrong checks can add a worked example, as can two misses.
- The latest self-rating, case reflection and each companion studio’s latest topic summary can suggest extra practice. An incorrect case, an unresolved reflection, an incomplete teach-back, uncertain or missed first attempts, and relearning or leech flags can prompt follow-up. A later confident local check resolves older prompts. A model’s hypothesis cannot trigger a grade.
- The profile shows lifetime first tries, accuracy when the same question returns at least 24 hours after the previous check, confident errors, unsure successes and four consecutive seven-day activity windows. Recurring reflection categories describe what the learner selected on multiple days. No personality, aptitude or exam-readiness score is inferred.

Difficulty levels and the learning plan are rules designed for this curriculum. Their learning benefit has not been measured in a learner study.

## Interpreting progress

| State | Meaning |
| --- | --- |
| New | No prior check or challenge miss |
| Learning | Some evidence, with a distinct or delayed check still needed |
| Demonstrated | Two confidently correct, distinct questions separated by at least 24 hours since the latest conflict |
| Needs review | A missed, unsure or due question requires attention |

An unsure or wrong answer restarts the sequence of qualifying checks. The app keeps earlier attempts and game rewards. At the same timestamp conflicting evidence wins. The original three-day star remains a reward and does not determine review intervals.

These labels describe observed performance on the available questions. The 24-hour rule is a heuristic. FSRS estimates recall of an individual item. Neither measure predicts a certification score. Source reconstruction, vocabulary matching, tutor interactions and lab success cannot validate independent transfer. No model response can change scores.

## Checks

The learning tests compare dates and recall against the installed scheduler and exercise replay, reverse-order histories, same-time conflicts, misses on challenges, one-item banks, independent checks and repeated practice. Browser tests cover direct practice, filters, the evidence display, backup recovery and cross-device transfer. Graph tests cover cycle handling, unlinked imports and foundation ranking. Planner tests check level selection, directed practice, returned studio results and FSRS precedence. Browser tests trace a learner through both case branches, source-checked AI feedback, self-rating, backup and reload. Real-world retention and transfer outcomes still require learner evaluation.

## Fill-the-blank pictures (decision, Dec 2026)

- A review or another-angle round ends with one picture question when the learner has already seen a drawing in that topic.
- The question hides one highlighted (bold) caption word of the drawing. The two other choices are highlighted words from the topic's other drawings. A drawing with no such word, or a topic with fewer than two other words, gives no question.
- Choice order and the hidden word come from an FNV-1a hash of the card ID, so every device (web and iPhone) builds the same question. Generated IDs end in `#blank`; they are never stored in pack files.
- These questions are practice only. They are not graded checks and never change mastery or reviews.
- Acceptance: `test/blanks.test.ts`; checked against the private Units 1–3 drawings (44 of 44 produce a question).
