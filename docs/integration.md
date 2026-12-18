# File exchange and optional device sync

## Flashcard Studio

Open **My files → Flashcard Studio & Test Prep Studio**. Choose all topics, missed or unsure topics, or one topic. Review the cards, then save a Markdown note. Place it in the Obsidian vault used by Flashcard Studio. The default syntax is a `#flashcards` tag followed by single-line `Question::Answer` cards. Keep one copy of a generated note to avoid importing duplicates.

The exporter uses practice prompts, choices, correct answers and explanations from lesson cards. It escapes delimiter and markup collisions, removes exact repeats within the export and never adds a schedule comment. See [the companion parser](https://github.com/Almalkiid/Flashcard-Studio/blob/main/src/cards/parse.ts). This path creates new cards. The learner controls the note and its schedules.

After reviewing the cards, use **Open reviewed flashcards** to read the same Markdown file. Matching requires an unchanged exported card front and back and a supported active FSRS-6 or FSRS-7 schedule comment with a last review time. See [the companion schedule writer](https://github.com/Almalkiid/Flashcard-Studio/blob/main/src/scheduling/schedule/fsrs-state.ts). The summary counts reviewed cards once per topic and records how many are in relearning or marked as leeches. Ambiguous, suspended, unreviewed and unsupported cards are skipped. A schedule supplies no accuracy score here. Memory parameters and raw review logs stay with Flashcard Studio.

## Test Prep Studio

Built-in and book courses can export a Test Prep Studio v1 question backup with empty progress. Use **New subject → Open a question file** in Test Prep Studio. Its restore action can replace a learner's existing progress. The personal import slot does not re-export its private exam bank.

Open the results backup inside the same Study Studio subject. The panel compares matched questions, counts the first attempt, reports uncertain answers and links back to lesson practice. Unmatched records stay out of the report. The preview never modifies Study Studio grades. See [the backup reader](https://github.com/Almalkiid/Test-Prep-Studio/blob/main/src/core/session.ts).

### Using results in your plan

Preview a single file up to 32 MB. Select **Use in learning plan** to save the changed per-topic totals and latest source dates. Each file is a snapshot of the topics it covers. A later snapshot for the same source and topic can replace the earlier summary, so use a complete file for that topic. Repeated imports and older results do not add practice. These summaries can suggest a lesson and help filter exports for review. No companion application is edited or polled in the background.

## Pair two devices

1. Open the same course on both devices. For a book, use **Save course file** and **Open saved course**. For the personal slot, load the same bank and pack on both. Keep a progress backup on each device.
2. On the first device go to **My files → Sync across devices**. Enter a trusted private HTTPS WebDAV folder, username and app password. Use a dedicated app password with limited permissions. The selected server receives these login details.
3. Choose **Create pairing key**, save the complete key in a password manager, acknowledge it and choose **Sync now**. Keep the key separate from the server login. A lost key cannot be recovered by Study Studio.
4. On the other device enter the same folder and login, paste the original pairing key and choose **Sync now**. Sync again on the first device to collect any changes made on the second.
5. Optionally enable automatic sync on the subject map for this session. It checks when returning to the map, changing progress, reconnecting or bringing the page to the foreground. Reloading or disconnecting clears the connection and key. There is no background service.

### Server requirements

Use an existing folder with HTTPS, HTTP Basic authentication, GET and PUT, strong ETags, and conditional writes with `If-Match` and `If-None-Match`. Cross-origin deployments must answer OPTIONS and allow the app's exact origin, the methods above and the Authorization, Content-Type, If-Match and If-None-Match headers. Expose ETag on reads. Redirects are refused. Loopback HTTP is supported for local development only. Many file hosting services do not offer this browser access. If pairing cannot be configured, exchange the separate progress JSON files manually.

### Data and failure handling

Each subject has a separate encrypted file limited to 8 MiB. The personal namespace includes a digest of bank name and sorted question, topic and unit identities. Book identities depend on the generated lessons and questions. A file contains progress, including event IDs, unit and topic names, check IDs, timestamps, correctness, confidence, shown card IDs and challenge answers. Optional coaching events store prerequisite links and removals, case IDs, outcomes and selected reason categories, teach-back ratings and modes, and approved studio summaries. Each event carries an ID, timestamp, unit and topic. Both backup and encrypted transfer include those events. The sync upload excludes books, bank questions, explanations, drafts, voice recordings, AI replies and credentials. Use the updated version on all devices before syncing new coaching data. Older readers can omit the optional events when writing back progress.

The browser generates a random 256-bit key and uses Web Crypto AES-GCM with a fresh 96-bit nonce and the course filename as authenticated data. The server can still observe account identity, access times, filenames and file sizes. Sync does not protect an unlocked browser, prevent server deletion or guarantee recovery without backups. Keep an independent local export.

A sync reads and authenticates the remote file, merges events, writes conditionally and verifies the new record by reading it back. Concurrent changes cause bounded retries. Failed decryption, invalid records and missing strong ETags prevent replacement. New work gets random event IDs. Legacy events have no UUID, so identical old records with equal timestamps and content cannot always be distinguished. Importing a backup preserves earned history and cannot delete attempts. Multiple tabs editing one browser database remain unsupported.
