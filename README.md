# Study Studio

Study Studio is a mobile-friendly study app. Choose a subject, work through short lessons and return to topics that need practice. The app runs in the browser without an account or an AI key.

## Choose a subject

| Subject | What you can study | How to start |
| --- | --- | --- |
| Statistics | Mean, median, outliers, range, proportions, probability, independent draws and sampling bias | Open the first round or move one point in the bus wait experiment. |
| Physics | Distance, displacement, speed, velocity, acceleration, net force, mass and action–reaction pairs | Open the first round or change the force and mass of a cart. |
| CIA Part 2 | Topics from your own question bank and study pack | Open your [Test Prep Studio](https://github.com/Almalkiid/test-prep-studio) question backup, then a matching study pack in **My files**. Both files use JSON. |

Each built-in starter course has two units, six topics, 48 original lesson and practice cards, and 30 separate check questions. The labs give immediate feedback and can be repeated freely. Only completed rounds and challenges contribute to progress. Private study packs, books and commercial question banks stay outside the public build.

## Learn and review

1. Start with **Up next** or choose an unlocked stop on the map. A new topic opens with a prediction, two explanations and another practice question. Use **Say more** for a different example. Advance at your own pace.
2. Answer the check question and choose **Sure** or **Unsure** before checking. A confident correct answer passes the topic. After three days, a short review tests recall.
3. An incorrect or unsure check brings back the topic with another explanation. After two misses on a new topic, you can try another topic in that unit before returning to it. Missed questions in a completed challenge also prompt review. Earlier passes and stars are preserved.
4. Work toward five rounds per subject each day. Reviews count. The unit challenge requires four correct answers out of five. The final challenge in each starter course requires eight out of ten. Questions are reused as the pool runs out.

Imported courses also support larger section challenges and a 100-question weighted practice set. The map reports when a bank lacks enough distinct questions. The practice targets are internal learning goals and do not estimate an official score.

## Keep progress safe

The browser stores progress separately for each subject in IndexedDB. Existing personal files and progress keep their original storage keys. There is one personal import slot. Topic and unit names in a pack must match the bank.

- In **My files**, use **Back up my progress** for each subject. Keep the original question bank and study pack separately. Clearing browser data can remove all local copies.
- Restore inside the matching subject to merge completed rounds and challenges. Older backups without a subject label belong to the personal slot. If an older answer cannot be assigned to a unique unit, it stays in history without awarding a pass.
- If saving fails, retry or export the in-memory progress before closing the tab. If reading storage failed, saving stays disabled to protect the unread data. Use one tab at a time. There is no automatic cross-device sync.

## Develop locally

Use Node.js 22 as in the publishing workflow. Run `npm ci` and `npm run dev`. The public checks are reproducible without any private material.

```sh
npm test
npm run build -- --base=./
node scripts/check-public.mjs dist
npx playwright install chromium
npm run test:browser
```

The build runs the TypeScript checker. The browser test starts a local preview of the built app and checks both labs, confidence, imports, progress isolation, review recovery and failed saves. Set `CHROMIUM_BIN` to use an existing Chromium executable. Set `SCREENSHOTS` to a temporary directory to save screenshots.

For optional private checks set `PACKS_DIR` to a directory of individual unit pack JSON files. Also set `BANK_FILE` to the corresponding Test Prep Studio backup to check topic names against the bank. Keep both outside the repository.

## Design and roadmap

These documents describe the broader product plans. The sections above describe what runs today.

- [Product vision](docs/vision.md)
- [Architecture](docs/architecture.md)
- [Adaptive learning engine](docs/adaptive-engine.md)
- [Integration contracts](docs/integration.md)
- [Development roadmap](docs/roadmap.md)
- [MVP acceptance criteria](docs/acceptance.md)
- [Agent instructions](AGENTS.md)

License: MIT. User-uploaded educational content remains subject to its original rights.
