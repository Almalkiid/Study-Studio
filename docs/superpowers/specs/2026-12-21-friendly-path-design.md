# A friendlier path (web and iPhone)

**Why:** starting should be easy, a mistake should come back until it is understood, and one bad day should not erase the habit.

**Approach chosen:** optional stops and habit rules worked out from the existing record. The saved format, map unlocking, stage numbers and review dates stay as they are. Not chosen: new node kinds inside `buildMap` (would change numbering, unlocking and the plan) and stored streak counters (would conflict when two devices merge).

## Rules (same on web and iPhone)
1. **Missed questions return.** A missed lesson card comes back at the end of the cards until it is right. A missed check, fix or boss question comes back once the questions are finished. Returns are practice: only the first answer is recorded. They can be skipped.
2. **Study days and rest days.** The count is days studied. A missed day uses one of 2 rest days. Every 5 study days earn one back, up to 2. With none left the count starts again; a count of 3 or more can be earned back by answering 3 questions in one day, within 3 days of it ending.
3. **One-minute start.** Offered before the first answer of the day: a due review if there is one, else the passed topic seen longest ago, else the first two cards of the next topic. Then one question.
4. **Fix past mistakes stop.** Before a unit's boss, when it has mistakes from an earlier day. Up to 5 questions, oldest first. A mistake closes after right and sure answers on two days (`openMistakes`). Answers are recorded like any check.
5. **Case stop.** Before a unit's boss once a topic is passed. Uses `scenarioFor`; topics without a saved reflection come first.
6. **Look.** Violet main colour, lavender background, rounded headings, raised buttons, amber for wrong answers, and an original animal guide (first a mountain goat, now a choice of four friends). No points, leagues, energy limits or guilt messages.

## Checks
Unit tests for every rule, the parity fixture for the iPhone, the browser journeys, and screenshots in light and dark, phone, wide and Duo.
