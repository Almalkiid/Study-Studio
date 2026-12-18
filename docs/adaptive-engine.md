# Adaptive learning and retention

## Decisions

The learner requested spaced repetition inside Study Studio. This revises the initial design's division of responsibilities. Flashcard Studio owns its own card histories. Study Studio schedules its own check questions and does not edit another application's schedules. A concept is identified by its course, unit and topic. A memory item adds the question ID. Switching between questions must never extend the memory interval of an untested question.

The implementation uses [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 5.4.2, deterministic intervals, 90% requested retention and no short-term learning steps. Lessons already supply immediate remedial work. The app replays the event history after load, restore and sync. Incorrect answers map to Again, correct unsure answers to Hard and correct confident answers to Good. A challenge miss counts as Again. A challenge success has no confidence choice and cannot substitute for a check. Retired question IDs do not create scheduled reviews. No FSRS state is exchanged with Flashcard Studio.

## How the next recommendation is chosen

1. Confident mistakes, other misses and unsure answers trigger another explanation and a fresh check where available. After two misses the learner gets two worked examples. A weak unpassed stage can wait while a sibling in the unit is attempted. It must still be passed to complete the unit.
2. For overdue questions, review the earliest scheduled question within a concept. When several concepts have due questions, lower estimated recall ranks first.
3. Offer another question after 24 hours to gather independent evidence. If a memory item is also due, handle that first. A concept with only one eligible item cannot offer this independent check.
4. Continue with an available new topic or challenge. Preserve curriculum order to break ties. The learner can start another concept from the evidence panel or Test Prep report. Started concepts stay available for review outside the sequential path.
5. Built-in lessons have selected prerequisite links for suggestions. Uploaded books and private courses get no invented prerequisites.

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

The learning tests compare dates and recall against the installed scheduler and exercise replay, reverse-order histories, same-time conflicts, misses on challenges, one-item banks, independent checks and repeated practice. Browser tests cover direct practice, filters, the evidence display, backup recovery and cross-device transfer. Real-world retention and transfer outcomes still require learner evaluation.
