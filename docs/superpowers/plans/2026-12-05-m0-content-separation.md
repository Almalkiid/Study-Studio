# M0 Content separation: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ed's HOCK-derived cards and his progress become private, exportable and restorable. Study Studio stops writing Test Prep Studio's storage, and the public site and repository no longer distribute HOCK material.

**Architecture:**
- Study Studio gets its own IndexedDB database. On first load it copies, never moves, its legacy record and the bank it last read from the shared default store.
- Progress can be exported to a file and restored by merging.
- Card packs stop being bundled. The learner imports a pack file (the current legacy format), which is kept in the app's own database.
- A CI guard fails any public build that contains HOCK material.
- The destructive clean-up runs last, one approved step at a time.

**Tech Stack:** Preact, Vite, TypeScript (strict), Vitest, idb-keyval (`createStore`), GitHub Actions and Pages, `gh` CLI.

**Spec:** `docs/superpowers/specs/2026-12-05-learning-platform-design.md`, approved by Ed on 5 Dec 2026. Relevant parts: §8, ADR-02, ADR-15, §7.1–7.3 and the M0 row of §9.

## Global Constraints

- **Ed's saved progress must never be lost or reset.**
  - Legacy keys in the default store (`"study"`, `"bank"`) are only ever **read**, never written or deleted.
- **Test Prep Studio's `"bank"` key belongs to Test Prep Studio.** After Task 1, Study Studio never writes the default store.
- **Destructive steps** need Ed's explicit "yes" at the time they run, in chat:
  - deleting artifacts;
  - rewriting or replacing history;
  - unpublishing Pages;
  - renaming or making repositories private.
- **Commits:**
  - no AI attribution lines;
  - work on a branch;
  - Ed merges, or approves merging.
- **Code style:** 4-space indent, double quotes, the existing doc-comment style. Plain-English UI text, as in the existing screens.
- **Scope:** no change to the round, map or exam logic.

## Release order (why the tasks are sequenced this way)

**Release A** (Tasks 1–3) ships with the packs **still bundled**:
- namespaced storage;
- back up and restore;
- pack import.

Ed then backs up on his iPhone and restores on a second device. This is the **gate (Task 4)**.

**Only after the gate,** Release B (Tasks 5–7) removes the bundled packs. The destructive clean-up (Tasks 8–11) follows, each step separately approved.

## Review Focus

1. **First load after Release A on a device with existing progress.** The map shows the same stars, passes and due glows as before. The default store's `"study"` is unchanged.
2. **Restore into a device that already has progress.** Results are merged, never replaced or duplicated. Restoring the same file twice changes nothing.
3. **A wrong file in either file picker** (the bank, a pack or a backup in the wrong button, malformed JSON). The app shows a plain notice, and nothing saved changes.
4. **Back up on iPhone home-screen mode.** A plain `<a download>` may do nothing in a standalone web app, so the Web Share path must work there.
5. **Release B on a device that never imported the pack.** The app shows the "Open your study pack" card instead of crashing on a missing pack. Progress is kept, ready for when the pack arrives.

---

### Task 1: Study Studio's own storage, copying the legacy record once

**Files:**
- Modify: `src/store.ts`
- Test: `test/store.test.ts` (new)

**Interfaces:**
- Produces:
  - `interface Kv { get<T>(key: string): Promise<T | undefined>; set(key: string, value: unknown): Promise<void> }`
  - `loadFrom(own: Kv, legacy: Kv): Promise<{ bank: Bank | null; study: Study; pack: Pack | null }>`
- `load()` keeps its name and now also returns `pack`. It calls `loadFrom` with:
  - `own` = idb-keyval on `createStore("study-studio", "kv")`;
  - `legacy` = idb-keyval's default store.
- `saveStudy` and `openQuestionFile` write to `own` only.
- `savePack(pack: Pack): Promise<void>` writes `own` key `"pack"`.

- [ ] **Step 1: Write the failing tests** with an in-memory `Kv` (`const mem = (init = {}) => { const m = new Map(Object.entries(init)); const writes: string[] = []; return { kv: { get: async (k) => m.get(k), set: async (k, v) => { writes.push(k); m.set(k, v); } }, m, writes }; }`):
  - `"copies the legacy study and bank into its own store on first load, and never writes the legacy store"`:
    - legacy has `study` S and `bank` B; own is empty;
    - expect the result `study` toEqual S and `bank` toEqual `withFullNames(B)`;
    - expect own `m.get("study")` toEqual S;
    - expect legacy `writes` toEqual `[]`.
  - `"prefers its own store once it has a record"`:
    - own has `study` S2, legacy has S1;
    - expect `study` toEqual S2.
  - `"starts empty when neither store has anything"`:
    - expect `{ bank: null, study: emptyStudy(), pack: null }`.
  - `"returns the imported pack from its own store"`.
- [ ] **Step 2:** `npx vitest run test/store.test.ts`. Expect FAIL: `loadFrom` is not exported.
- [ ] **Step 3:** Implement `Kv`, `loadFrom` and `savePack`, and rewire `load`, `saveStudy` and `openQuestionFile` in `src/store.ts`.
  - The legacy bank is copied into `own` only when `own` has none.
  - Keep the existing try/catch fallback for private windows.
- [ ] **Step 4:** `npx vitest run`. Expect all to pass.
- [ ] **Step 5:** Commit: `git add src/store.ts test/store.test.ts && git commit -m "Keep Study Studio's data in its own store, copying the old record once"`

### Task 2: Back up and restore progress

**Files:**
- Create: `src/core/progress-file.ts`
- Modify: `src/ui/app.tsx` (Home: a "Your progress" card), `src/ui/parts.tsx` (`saveFile`)
- Test: `test/progress-file.test.ts` (new)

**Interfaces:**
- `progressFile(study: Study, now: number): string` produces JSON:
  - `{"format":"study-studio-progress","schemaVersion":1,"exportedAt":<ISO>,"study":<Study>}`
  - pretty-printed with 1-space indent;
  - it never includes the bank or packs.
- `readProgressFile(text: string): Study | null`:
  - null for bad JSON, a wrong `format`, `schemaVersion` ≠ 1, or a `study` without arrays `results` and `shown`;
  - a missing `exams` is read as `[]`.
- `mergeStudy(a: Study, b: Study): Study`:
  - `results`: union keyed by `${topic}\n${questionId}\n${at}`, sorted by `at`;
  - `shown`: `a` then the new ids from `b`;
  - `exams`: union keyed by `${id}\n${at}`, sorted by `at`.
- `saveFile(name: string, text: string): Promise<void>` in parts.tsx:
  - uses `navigator.share({ files: [new File([text], name, { type: "application/json" })] })` when `navigator.canShare?.({ files: [...] })` is true;
  - otherwise uses an `<a download>` blob link.

- [ ] **Step 1: Write the failing tests:**
  - `"round-trips a study through a progress file"`:
    - `readProgressFile(progressFile(s, NOON))` toEqual `s`.
  - `"rejects files that are not Study Studio progress"`:
    - Test Prep backup JSON, `{}`, `"x"` and `schemaVersion: 2` all give null.
  - `"merging adds what is new and never duplicates"`:
    - `mergeStudy(a, b)` contains each result once;
    - `mergeStudy(m, b)` toEqual `m`, so merging twice is idempotent;
    - `mergeStudy(emptyStudy(), a)` toEqual `a` with `exams` defaulted.
- [ ] **Step 2:** Run them. Expect FAIL: the module is missing.
- [ ] **Step 3:** Implement `progress-file.ts` and `saveFile`.
- [ ] **Step 4: Add the "Your progress" card to Home**, below the map:
  - **Button "Back up my progress":** `saveFile("Study Studio progress YYYY-MM-DD.json", progressFile(study, Date.now()))`.
  - **FileButton "Restore from a backup":**
    - read the file, then `mergeStudy(study, restored)`, then `keep()`;
    - a notice says "Restored: N answers added." or "That is not a Study Studio backup.";
    - nothing changes on a bad file.
  - Wire `keep` into Home through a new prop, `onStudy`.
- [ ] **Step 5:** Run `npx vitest run`, then `npm run build`. Both pass.
- [ ] **Step 6:** Commit: `git add -A src test && git commit -m "Back up and restore your progress"`

### Task 3: Import a study pack (legacy format)

**Files:**
- Modify: `src/core/pack.ts`, `src/ui/app.tsx`
- Test: `test/pack.test.ts` (new cases)

**Interfaces:**
- `joinPacks(packs: Pack[]): Pack` moves from app.tsx:16 unchanged: subject from the first pack, the first `source` found, topics concatenated.
- `readPackFile(text: string): { pack: Pack } | { problem: string }`:
  - accepts one `Pack` or a `Pack[]`;
  - every pack must pass `checkPack`;
  - all packs must share one `subject`;
  - joined topics must have unique `unit\ntopic`;
  - otherwise it returns the first problem in plain words.
- **App state changes:**
  - App state becomes `{ bank, study, pack }`, filled from `load()`. `pack` is the imported pack, or else the bundled join. The bundled join stays only until Task 5.
  - `buildMap(bank, pack)` and Home's subject read `pack` from state.
  - `Feed`/`FeedCard` receive `book: string` (`pack.source ?? "Book"`) as a prop. This replaces the module-level `pack`.
  - Home gets a FileButton "Open a study pack" (`accept=".json"`): it calls `readPackFile`, then `savePack`, then sets state, and shows a notice on a problem.

- [ ] **Step 1: Write the failing tests:**
  - `"reads one pack or a list of packs and joins them"`;
  - `"refuses a pack with problems, a mix of subjects, or a topic twice"`;
  - `"refuses JSON that is not a pack"`.
  - Use the existing `valid()` / `topic()` fixtures.
- [ ] **Step 2:** Run them. Expect FAIL.
- [ ] **Step 3:** Implement `joinPacks` and `readPackFile`, and move pack state into App as specified.
- [ ] **Step 4:** Run `npx vitest run` and `npm run build`.
- [ ] **Step 5: Manual check in Chrome** (`npm run dev`):
  - the map is unchanged with the bundled packs;
  - importing a combined file works:
    - build it with `node -e 'const fs=require("fs");const d="packs";console.log(JSON.stringify(fs.readdirSync(d).sort().map(f=>JSON.parse(fs.readFileSync(d+"/"+f)))))' > "$SCRATCH/cia-part-2.pack.json"`;
  - back up, then restore into a fresh profile, gives the same stars.
- [ ] **Step 6:** Commit, push the branch, and open **PR "Release A"**. Ed approves the merge. After merging, confirm the Publish run succeeds and the live bundle has the new store name, `study-studio`.

### Task 4: GATE: Ed's progress backed up and restored (Ed, manual)

- [ ] **Step 1:** On the iPhone home-screen app, Ed reopens the app after Release A goes live.
  - The map must look exactly as before.
  - He taps **Back up my progress** and saves the file to Files → Google Drive → `My Drive/4. Projects/Study Studio/`.
- [ ] **Step 2: I check the file.**
  - `readProgressFile` must accept it.
  - Its results count must match what the iPhone shows; I report the count.
- [ ] **Step 3: Restore check on a second device.**
  - On a second device (the Mac's Chrome, a fresh profile), open the site and restore the file.
  - Ed or I compare the stars, passes and due glows with the iPhone, using screenshots of both.
- [ ] **Gate:** both match. **Release B does not start until this passes.**

### Task 5: Stop bundling packs; keep them private

**Files:**
- Delete: `packs/*.json` (all 17) from the public repository.
- Modify:
  - `src/ui/app.tsx`: remove the `import.meta.glob`; with no pack, Home shows only the "Open a study pack" card.
  - `test/pack.test.ts`: the all-packs test and the bank-names test read from `process.env.PACKS_DIR` with `it.runIf(existsSync(...))`, like `BANK_FILE`.
- Create (outside the repository):
  - the private repository **`Almalkiid/study-studio-content-private`**: `gh repo create --private`. It holds a full `git push --mirror` of Study-Studio as it stands, so the history is preserved, plus `packs/` and the combined `cia-part-2.pack.json`.
  - A copy of `cia-part-2.pack.json` in `~/Google Drive/My Drive/4. Projects/Study Studio/`.

**Interfaces:**
- Consumes: Task 3's import path. Home with `pack === null` must not call `buildMap`.

- [ ] **Step 0:** Before removing anything, run `npm run build && cp -R dist "$SCRATCH/dist-with-packs"`. Task 6 needs it as its failing fixture.
- [ ] **Step 1:** Create the private repository and mirror-push. Verify with `gh repo view Almalkiid/study-studio-content-private --json visibility` (PRIVATE) and `git ls-remote` (all branches present).
- [ ] **Step 2:** Write the combined pack to the private repository and to Drive. Verify that `readPackFile` accepts it, with 55 topics and 554 cards.
- [ ] **Step 3:** Change the tests to use `PACKS_DIR`. Confirm `PACKS_DIR=<private>/packs npx vitest run` passes, and that it also passes without the variable, with the two tests skipped.
- [ ] **Step 4:** Remove the glob and the bundled packs (`git rm packs/*.json`), and handle `pack === null` in App and Home.
- [ ] **Step 5:** Run `npx vitest run` and `npm run build`. Then `grep -ci hock dist/assets/*.js` must print 0 for every file.
- [ ] **Step 6:** Commit: `"Stop shipping card packs: open your own pack instead"`.

### Task 6: Public-build guard in CI

**Files:**
- Create: `scripts/check-public.mjs`
- Modify: `.github/workflows/publish.yml` (a step after the build: `node scripts/check-public.mjs dist`)

**Interfaces:**
- `check-public.mjs <dir>` exits 1 and lists the file and match when:
  - any file under `<dir>` matches `/HOCK/i`, or contains a pack card id `/"u\d+[a-z]-\d+"/`;
  - or `git ls-files packs/` is non-empty.
- Otherwise it prints "Public build is clean" and exits 0.

- [ ] **Step 1:** Run the script against the Task-3 build that still has packs (saved before Task 5 as `$SCRATCH/dist-with-packs`). Expect exit 1, naming `HOCK`.
- [ ] **Step 2:** Run it against the current `dist`. Expect exit 0.
- [ ] **Step 3:** Add the workflow step and commit: `"Fail the public build if it carries private study material"`.

### Task 7: Release B (Ed approves the merge)

- [ ] **Step 1:** Push and open **PR "Release B"**. The PR text tells Ed what to do on each device:
  - after the update, open the pack file from Drive once per device;
  - the progress stays.
- [ ] **Step 2:** After Ed's merge:
  - the Publish run is green, including the guard;
  - the live bundle has 0 `HOCK` matches (`curl` the live JS);
  - on the Mac, importing the pack shows the same map as before.
- [ ] **Step 3:** Ed imports the pack on his iPhone and confirms the map and stars are unchanged.

### Task 8: Delete old build artifacts (needs Ed's "yes")

- [ ] **Step 1:** List them: `gh api repos/Almalkiid/Study-Studio/actions/artifacts --paginate -q '.artifacts[]|"\(.id) \(.name) \(.created_at)"'`. Show Ed the count, which was 17 on 5 Dec.
- [ ] **Step 2:** After Ed says yes, delete each one with `gh api -X DELETE repos/Almalkiid/Study-Studio/actions/artifacts/<id>`. The `total_count` afterwards includes only artifacts created after Release B, and those passed the guard.

### Task 9: Clean public history (needs Ed's "yes" at each sub-step)

This is the recommended method from spec §8 step 4(b).

- [ ] **Step 1:** In a fresh clone (scratch), run `git filter-repo --path packs/ --invert-paths`.
  - Then search all history for HOCK-derived content: `git log -p --all | grep -ci 'HOCK\|"u[0-9]\+[a-z]-[0-9]\+"'`.
  - Mentions of the word HOCK in design and plan docs are allowed only where they discuss the policy. List them for Ed.
  - Card text must give 0 matches.
- [ ] **Step 2 (yes needed):** unpublish Pages on the old repository: `gh api -X DELETE repos/Almalkiid/Study-Studio/pages`. Confirm that the site URL returns 404.
- [ ] **Step 3 (yes needed):** rename the old repository to `Study-Studio-archive` and make it private.
- [ ] **Step 4 (yes needed):** create the new public `Almalkiid/Study-Studio` and push the cleaned history (`main` only). Re-enable Pages (source: GitHub Actions), and re-run Publish.
- [ ] **Step 5:** Verify:
  - the site URL serves the new build;
  - the iPhone home-screen app still opens with its progress (same origin);
  - an old raw URL `https://raw.githubusercontent.com/Almalkiid/Study-Studio/37679f4/packs/cia-part-2-unit-01.json` returns 404.

### Task 10: Update the records

- [ ] **Step 1:** Update `README.md`:
  - "Study packs are imported; none ship with the app";
  - how to make a pack (the legacy format) until M1's schema arrives.
- [ ] **Step 2:** Update the vault Dev Tools dashboard with M0 done, the evidence links, and the private repository and Drive location of the pack.
- [ ] **Step 3:** Update the project memory file with the new storage name, the private repository and where the pack lives.

## Deviation from the spec, for Ed

Spec §8 step 2 says the public site shows a licensed demo subject until a pack is imported. Today's map needs a question bank, so a demo subject cannot work before M1's subject profile, and its content arrives in M6. Until then, the empty site shows the "Open your question file" and "Open a study pack" cards.
