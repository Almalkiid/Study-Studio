# File exchange and optional device sync

## Flashcard Studio

Open **My files → Flashcard Studio & Test Prep Studio**. Choose all topics, missed or unsure topics, or one topic. Review the cards, then save a Markdown note. Place it in the Obsidian vault used by Flashcard Studio. The default syntax is a `#flashcards` tag followed by single-line `Question::Answer` cards. Keep one copy of a generated note to avoid importing duplicates.

The exporter uses practice prompts, choices, correct answers and explanations from lesson cards. It escapes delimiter and markup collisions, removes exact repeats within the export and never adds a schedule comment. See [the companion parser](https://github.com/Almalkiid/Flashcard-Studio/blob/main/src/cards/parse.ts). This path creates new cards. It does not synchronize vault files or import FSRS logs.

## Test Prep Studio

Built-in and book courses can export a Test Prep Studio v1 question backup with empty progress. Use **New subject → Open a question file** in Test Prep Studio. Its restore action can replace a learner's existing progress. The personal import slot does not re-export its private exam bank.

Open the results backup inside the same Study Studio subject. The panel compares matched questions, counts the first attempt, reports uncertain answers and links back to lesson practice. Unmatched records stay out of the report. The preview lasts only while the panel is open and never modifies Study Studio grades. See [the backup reader](https://github.com/Almalkiid/Test-Prep-Studio/blob/main/src/core/session.ts).

## Pair two devices

1. Open the same course on both devices. For a book, use **Save course file** and **Open saved course**. For the personal slot, load the same bank and pack on both. Keep a progress backup on each device.
2. On the first device go to **My files → Sync across devices**. Enter a trusted private HTTPS WebDAV folder, username and app password. Use a dedicated app password with limited permissions. The selected server receives these login details.
3. Choose **Create pairing key**, save the complete key in a password manager, acknowledge it and choose **Sync now**. Keep the key separate from the server login. A lost key cannot be recovered by Study Studio.
4. On the other device enter the same folder and login, paste the original pairing key and choose **Sync now**. Sync again on the first device to collect any changes made on the second.
5. Optionally enable automatic sync on the subject map for this session. It checks when returning to the map, changing progress, reconnecting or bringing the page to the foreground. Reloading or disconnecting clears the connection and key. There is no background service.

### Server requirements

Use an existing folder with HTTPS, HTTP Basic authentication, GET and PUT, strong ETags, and conditional writes with `If-Match` and `If-None-Match`. Cross-origin deployments must answer OPTIONS and allow the app's exact origin, the methods above and the Authorization, Content-Type, If-Match and If-None-Match headers. Expose ETag on reads. Redirects are refused. Loopback HTTP is supported for local development only. Many file hosting services do not offer this browser access. If pairing cannot be configured, exchange the separate progress JSON files manually.

### Data and failure handling

Each subject has a separate encrypted file limited to 8 MiB. The personal namespace includes a digest of bank name and sorted question, topic and unit identities. Book identities depend on the generated lessons and questions. A file contains progress, including event IDs, unit and topic names, check IDs, timestamps, correctness, confidence, shown card IDs and challenge answers. The upload excludes books, bank questions, explanations and AI credentials.

The browser generates a random 256-bit key and uses Web Crypto AES-GCM with a fresh 96-bit nonce and the course filename as authenticated data. The server can still observe account identity, access times, filenames and file sizes. Sync does not protect an unlocked browser, prevent server deletion or guarantee recovery without backups. Keep an independent local export.

A sync reads and authenticates the remote file, merges events, writes conditionally and verifies the new record by reading it back. Concurrent changes cause bounded retries. Failed decryption, invalid records and missing strong ETags prevent replacement. New work gets random event IDs. Legacy events have no UUID, so identical old records with equal timestamps and content cannot always be distinguished. Importing a backup preserves earned history and cannot delete attempts. Multiple tabs editing one browser database remain unsupported.
