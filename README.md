# Study Studio

Study Studio is a browser-based learning app. Choose a subject, predict an outcome, experiment and answer a check question. **Up next** explains what to study next. Study material and progress live on your device. Studying, building courses and scheduling reviews work without accounts, AI keys or a sync service.

## Start a course

| Subject | What you can study | First activity |
| --- | --- | --- |
| Statistics | Mean, median, outliers, range, proportions, probability, independent draws and sampling bias | Move a point in a dot plot and watch two measures of centre. |
| Physics | Motion, displacement, acceleration, forces, mass and action–reaction pairs | Change the mass of a cart, then reverse its acceleration. |
| CIA Part 2 | Two original audit cases and your own questions and study pack | Choose **Try two audit scenarios** or open a Test Prep Studio question backup and matching pack JSON. |
| Your books | Reading and recall exercises from a selected passage | Choose **Create from a book**. Select a page or line range, preview the generated lessons and answers, choose the lessons and save. |

Both starter courses have two units, six topics, 48 original explanation and practice cards, 30 independent check questions and three challenges each. The library puts saved book courses and an existing personal import near the top.

**Inside lessons**, expand the experiment on an explanation card. Each of the twelve starter topics has its own experiment. Two additional illustrative models cover sampling and internal controls on matching topics. Other imported lessons can offer a phrase-ordering activity based on their own text. Activities can be reset and never add evidence to your grades.

**Book limits** are 64 MB for a PDF with selectable text or 8 MB for a UTF-8 Markdown or text file. Preview up to 100 pages or 2,000 lines and 600,000 extracted characters at once. Choose up to 100 lessons per course. Import a different range to study a longer book in parts. Scans require text recognition first. Unusual font encodings and page layouts can affect extraction. Check the preview against the original. Generated checks test the source wording and definitions. They do not establish transfer to a new situation.

## Try the coach

1. Open **Statistics → Scenarios → Run the help desk**. Choose **10 min** to explore why splitting the total evenly can give a different result from picking the middle call. Replay with **4 min** for a different follow-up.
2. Save a reflection. **My plan** will suggest a lesson with a reason. Choose catch-up, new topics or a balanced mix, then one, three or five suggestions. The profile below shows first attempts, returns after a day, confidence and recent activity. The study map still tracks challenges.
3. Open **Knowledge graph**. Search for a concept, select a connected topic or start with a suggested foundation. Add your own prerequisite links, including on imported lessons. The graph rejects circular dependencies.
4. Complete a round. After an unsure answer or a miss, **Investigate your answer** offers a case and a second decision based on the first. **Teach it back** lets you type an explanation or use English dictation on compatible browsers. Compare your words with the source, revise and save a self-rating. See the topic links or updated plan directly from the check.

Each starter topic has an original two-decision case. The two illustrative audit cases let you vary the omitted population’s late payment rate or move an approval across the release time. Other imported lessons reuse their practice cards. Neither case decisions nor self-ratings count as graded answers.

## Learn and review

- Choose **Up next** or use **Concepts** to search, filter by learning state, inspect evidence and practise a topic directly. The path still guides progression through challenges.
- New lessons open with a prediction and two explanations. Choose **Say more** for another example. On the final question, select an answer and **Sure** or **Unsure**, then check it.
- A confident correct check passes the stage. A miss or unsure answer brings back a different explanation and, where possible, a different question. Repeated misses prompt extra examples and may suggest a related foundation. A missed challenge question can reopen a concept. Earned stars stay in place.
- Each topic is a concept. **Demonstrated** requires confident correct checks on two different questions at least 24 hours apart since the latest error or unsure check. A topic with only one available question lacks that evidence. The rule is a learning heuristic. Completing a stage alone cannot demonstrate a concept.
- **FSRS** schedules each check question separately with a target of 90% recall. A different question can be offered after 24 hours to check understanding, even when the first question is due later. Estimated recall for a due question is separate from the concept state. See [the learning policy](docs/adaptive-engine.md).
- The daily goal is five rounds per subject. The starter unit challenge requires four of five correct answers and the final challenge requires eight of ten. Imported courses can have a 100-question weighted practice set when enough material exists. The scores are for practice only.

## Optional AI tutor

All core activities work without AI. When you opt in, preview the material and choose the provider before sending.

| Where | What the model receives | What you review |
| --- | --- | --- |
| Study tip & AI tutor | The graded question, answer choices used, confidence, source explanation and topic totals | An explanation and a follow-up question |
| Investigate with AI | Two case decisions with their keys and explanations, plus the original graded question when applicable | A possible misunderstanding and a question to test it. Choose yes, no or unsure. |
| Teach it back | The graded lesson excerpt, your draft and at most one previous draft and follow-up | Accuracy, completeness, reasoning, practical application, clarity and a diagram that connects a clue to the answer |
| Create from a book → Add AI practice | Only the selected excerpts for that lesson | A worked example, teach-back goal and application question. Check the proposed answer and quote, then approve or discard. |

The app checks that quoted passages match the supplied text. A matching quote cannot establish the accuracy of every claim. Model replies cannot change grades, mastery or review dates. Approved book practice becomes part of that course and its course export. Original graded checks stay unchanged.

- **On device** uses a compatible browser's [Prompt API](https://developer.chrome.com/docs/ai/prompt-api). A model download may be needed.
- **Gemini API** uses a personal key for one request. The browser can see the key. Use a restricted key on a trusted device. Only send material you have permission to share. The previewed material goes to Google on the send action. Provider terms and charges may apply. See [Google's structured output reference](https://ai.google.dev/gemini-api/docs/structured-output).

Dictation is separate from AI. Your browser may send audio to its speech service. You can always type. Study Studio keeps drafts and feedback in the current check only. A saved teach-back includes your chosen rating, review mode, topic and event details. API keys, audio and free-text answers stay out of progress files.

## Transfer study material and progress

Open **My files** in a subject. The companion apps communicate through files that you choose. See [integration and sync setup](docs/integration.md) for details.

| Goal | Action |
| --- | --- |
| Make flashcards | Preview topics and save Markdown to an Obsidian vault with Flashcard Studio. Existing schedules are left untouched. |
| Practise in Test Prep Studio | Save a question file from a built-in or book course. In Test Prep Studio use **New subject → Open a question file**. |
| Review Test Prep mistakes | Open a results backup to see first attempts, uncertainty and practice links. Choose **Use in learning plan** to keep topic totals. |
| Review flashcard difficulties | Open an exported Markdown note after reviewing its cards. Preview relearning and leech flags, then choose which file to apply. |
| Transfer a book course | Save a course file containing selected passages and questions. Use **Open saved course** on the other device. Keep the file private. |
| Save or restore progress | Back up each subject separately and restore inside the same subject. Keep the original files too. Clearing browser storage can remove local copies. |
| Sync across devices | Pair the same course with a compatible private WebDAV folder and key. Only encrypted progress is sent for sync. |

The original personal slot retains its storage keys. Older progress backups belong to that slot. If a save fails, retry or export before closing the tab. If reading progress fails, saving stays disabled for that course to protect unread records. Use one tab per device. Removing a book from the library removes the lesson content on that browser and keeps its progress for reimport.

## Develop and check locally

Use a current Node.js 22 release (22.13 or later) or Node 24. Run `npm ci` and `npm run dev`. To check the production bundle, run the following commands.

```sh
npm run lint
npm test
npm run build -- --base=./
node scripts/check-public.mjs dist
npx playwright install chromium
npm run test:browser
```

The build checks TypeScript. Browser tests use a generated PDF, simulated tutor, diagnosis, teach-back and book responses, a loopback WebDAV test server and separate browser contexts. Set `CHROMIUM_BIN` to use an installed Chromium executable. Set `SCREENSHOTS` to a temporary directory for local screenshots.

Set `PACKS_DIR` to a directory of private unit pack JSON files to run optional compatibility checks. Also set `BANK_FILE` to the corresponding Test Prep Studio backup for the topic matching test. Keep these files outside the public repository.

## Further reading

- [Current learning policy](docs/adaptive-engine.md)
- [Integration contracts and sync setup](docs/integration.md)
- [Design proposal and decision history](docs/superpowers/specs/2026-12-05-learning-platform-design.md)
- [Roadmap](docs/roadmap.md) and [acceptance goals](docs/acceptance.md)

License: MIT. Uploaded material remains subject to its original rights.
