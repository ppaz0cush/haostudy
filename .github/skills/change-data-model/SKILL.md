---
name: change-data-model
description: Change what HaoStudy stores - new or renamed fields, new kinds of records, changed meaning. Use for every change to src/domain/entities, because existing data and old backups must keep working.
---

# Change the data model

The user has years of data in the old shape. Changing it must never lose anything, and every backup that was ever made must stay readable.
There are two histories to continue: the **data format** (records as the app and backups know them) and the **database** (tables).
[docs/database.md](../../../docs/database.md) says where everything is and what its version is.

**What is stored only grows,** so that a bad update can be taken back without losing what was written since. Decide first:

- Something new: add it, with a value that means "not set".
- Another name: change only the words that the user sees.
- Another meaning, or other values: add a new property, and let the migration fill it from the old one, which stays as it is.
- Not needed any more: do not show it. The property and its column stay.

`npm run typecheck` and `npm test` name nearly every place that has to follow. What they do not name is said below.

1. **Type.** Change the entity in `src/domain/entities`. Give the field a value that means "not set" instead of making it optional.
2. **Data format.** Change `src/contract/schemas.ts`; the compiler reports when both do not agree. Append an entry to `MIGRATIONS` in
   `src/contract/migrations.ts` with the next version. It receives a record in the old shape and returns the new one, and upgrades old
   backups, data from the browser, changes that a tab had not saved before the update, and what the version history and the trash show.
   - Never change or remove an existing entry. Two branches must not use the same version for different changes.
   - Treat the input as unknown: a field may be missing.
3. **Database.** Add a file to `server/migrations` with the next number, by the rules in `docs/database.md`: add columns with a default, and
   never change a file that was applied to real data or is on `main`, because no database would notice, and every request would fail.
   `tests/build/migrations.test.ts` has the checksum of each file. Then add the field to `server/records/definitions.ts`; all SQL is made
   from it.
   - A new table that is private, or only derived from others, goes into its list in `server/maintenance/tables.ts`. Everything else is in every
     backup and can be read by programs.
4. **Creation.** Set the default in the `create…` operation.
5. **Tests.** `src/data/earlier-versions.test.ts` restores and imports data of every version, and `tests/build/migrations.test.ts` checks
   that steps 2 and 3 lead to the same result with it. Both fail until there is a backup of the new version. Make it with the app:

   ```bash
   npm run tool -- restore src/data/earlier-versions/<newest>.zip --data .tmp/example   # a folder that does not exist yet
   npm start -- --data .tmp/example                                                     # use what is new on one record, then stop it
   npm run tool -- backup --from .tmp/example --to .tmp/example-backup                  # becomes version-<n>-complete.zip
   ```

   The restored app has no password, and asks for a new one first. Leave everything else in it as it is: the tests compare titles, texts and reviews
   of all versions with each other. Never change these files afterwards. If the migration changes the meaning of something, state in the test what must come out.
   `server/records/records.test.ts` stores and reads one record of every kind; add the new field there.

6. **Demo content.** Adjust `src/mock-data/generate.ts` if the field should be visible there.
7. **Programs.** "Where a change goes" in `server/README.md` lists what the API, the search and assistants need, for a field and for a new
   kind of record, and what nothing reports.
8. **Readable backups.** `tests/tools/pages.test.ts` asks whether somebody who reads a backup without the app should see a new field of a topic, concept,
   question or template:
   `npx vitest run --project tools tests/tools/pages.test.ts`. It is not part of `npm run check`.
9. **Documentation.** `docs/domain.md` when a rule changes.

A new column of a table appears in all views that the user has saved; hide it in them by the migration if it would disturb.

A **new kind of record** begins with `Collections` in `src/domain/transaction.ts`, and the compiler names the rest. What it refers to is written
in `src/domain/references.ts`; undo, the trash, merging and restoring follow from there. Not reported: with a text of its own, every place
that says whose text it is ("A new kind of record" in `server/README.md`). Until they know the new kind, its text is shown as belonging to
nothing. `templates` is the example to follow: `git log --stat --grep 'feat(templates): keep'` shows every file. For a kind that belongs to
something else and is deleted with it, follow `attempts`: `git log --stat --grep 'attempts at a question are stored'`. It also needs a line where its owner is deleted
(`src/domain/operations`), and in `tests/tools/inspection.test.ts`, which deletes a question by hand.

**Several branches at once** take the same number of the migration and of the format. Whoever is merged later renames the SQL file, moves the entry in
`MIGRATIONS`, corrects the checksum in `tests/build/migrations.test.ts`, keeps the example of the other branch, and makes a new one for the
next version from it. The development data of the branch cannot be opened any more after that: `.wrangler/state` in the worktree can go,
because it only contains demo content.

**Records that everybody should have from the beginning** come from the migration as well, as the first templates did (version 7): `adds` in
its entry of `MIGRATIONS` for backups and new data, and `INSERT` in the SQL file for the data that is there. Both must be the same, with
fixed ids and dates; `tests/build/migrations.test.ts` compares them. Do not add them when the app starts, because then nobody could delete them.

A **new kind of block** in texts needs no new version and no migration. It needs its component and `src/features/documents/editor-schema.ts`,
`src/domain/document/vocabulary.ts`, `DocumentReader.tsx`, and `document-html.ts` and `markdown.ts` in `tools/backup/pages`; tests report each
of them. Not reported, so do not forget: its entry in `block-types.ts` (the “/” menu and “turn into”), how Markdown writes and reads it, what
programs are told about it in `server/documents/schema.ts`, an example in `tests/tools/awkward-content.ts`, and
`NEUTRAL` in `src/domain/document/same-content.ts` when the default of a new property is not empty. A version that does not know a block shows the text read-only and keeps it, so when
a block is given up, take away only its entry in the menu.

**Content that is loaded on demand** (like documents and drawings) goes into `CONTENT_TABLES` in `src/contract/stored.ts` instead. Follow
`drawings` through `src/data` and `server`: wire format, versions, snapshot, backup, merge, sync.

Saved filters are data as well. A new filter property needs its empty value and a migration of `savedViews` that adds it. The tables
would fill it in, but restoring a backup refuses views that lack a property.

**To take a change back** that the user has used already, never revert its migration, its version or its definitions:
[Going back when an update was bad](../../../docs/maintenance.md#going-back-when-an-update-was-bad).

An open tab can be older than the server. The version of the data format travels with every request, so an old tab is asked to reload;
what it had not saved is upgraded by step 2 then.
