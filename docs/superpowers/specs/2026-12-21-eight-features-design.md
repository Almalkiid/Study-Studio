# Eight additions (web and iPhone)

**Why:** make it easier to come back each day, prove that a unit has stuck, skip what is already known, and make lessons easier to see and hear.

**Approach chosen:** the two new tests are ordinary exam records with their own ids, so backups, sync and older records keep working. Everything else is a device setting that is never synced. Not chosen: new record kinds (older copies would reject the file), and a push server (the app has no server and should not need one).

## Rules (same on web and iPhone)
1. **Skip test** (`skip:<unit>`). A small "Know this unit? Take the skip test" button under the unit heading, only while the unit has no work in it, also when it is locked. 5 mixed questions, 4 right to pass, nothing marked until the end, once a day. Passing marks the unit's stages and boss as passed with no stars. The lessons stay playable. Failing changes nothing: no unlocked lessons, no mistakes, no reviews.
2. **Gold test** (`gold:<unit>`). Opens the day after the unit is passed. Same 5 questions and pass mark, nothing marked until the end, once a day. A passed boss is violet. After the gold test it is gold with a crown. Misses count as mistakes to fix.
3. **Results of both tests** list every missed question with your answer, the best answer and the explanation. There is no "One more look" round after them.
4. **Celebration.** The chosen friend jumps with confetti when the day's goal is reached, a unit is passed, a unit is skipped or a unit turns gold. Still with reduced motion.
5. **Read aloud.** A speaker button on every lesson card, question and explanation. A setting reads each new card by itself. Leaving the screen, answering or pressing again stops it.
6. **Sounds.** Two soft notes for right, one low note for wrong, a short rise for a celebration. Off until turned on.
7. **Larger text and shapes.** Text follows the device's text size, plus Standard, Large and Larger in the app on the web. Right and wrong always have a tick or cross, never colour alone, including in progress bars and result dots.
8. **Reminder.** Off until turned on, at a time you choose. Kind words only: no guilt, no lost-streak warnings, no topic names on the lock screen. iPhone: a notification, skipped on a day you already studied, and quiet after 7 days away. Web: a daily calendar event to add, because a closed website cannot remind anyone.
9. **Home Screen widget** (iPhone only, a website cannot have one). Today's questions out of 5, study days and rest days. It resets at midnight without opening the app.

## Settings
One "Settings" card or sheet with Reminder, Sounds, Read cards aloud, and Text size (web). Kept on the device.

## Checks
Unit tests for both tests, the parity fixture (`unitTests`) for the iPhone, browser journeys, and screenshots in light and dark, phone, wide and Duo, at normal and large text.

## Addition: a richer look and a choice of friend

- Four original friends: red panda (`panda`, the default), baby goat (`kid`), fox cub (`fox`) and penguin chick (`penguin`). The choice is `friend` in the device's settings, never in the study record. The chosen friend appears everywhere: beside the current stop, the one-minute start, verdicts, results, celebrations and the iPhone widget.
- The shaded scenery and coins from 0.5.0 return. A path joins the real positions of the stops, over hills, with sky and mountains at the top of each world. Words that sit on the path have a plain background.
- Drawings: `src/ui/guide.tsx`, `src/ui/scenery.tsx` and `src/ui/trail.tsx`. The iPhone draws the same shapes and drops its symbol icons.
