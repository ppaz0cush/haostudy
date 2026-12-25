---
name: change-data-model
description: Change what HaoStudy stores - new or renamed fields, new kinds of records, changed meaning. Use for every change to src/domain/entities, because existing data and old backups must keep working.
---

# Change the data model

The user has years of data in the old shape. Changing it must never lose anything, and every backup that was ever made must stay readable.
There are two histories to continue: the **data format** (records as the app and backups know them) and the **database** (tables).

1. **Type.** Change the entity in `src/domain/entities`. Give the field a value that means "not set" instead of making it optional.
2. **Data format.** Change `src/contract/schemas.ts`; the compiler reports when both do not agree. Append an entry to `MIGRATIONS` in
   `src/contract/migrations.ts` with the next version. It receives a record in the old shape and returns the new one, and upgrades old
   backups, data from the browser, changes that a tab had not saved before the update, and what the version history and the trash show.
   - Never change or remove an existing entry. Two branches must not use the same version for different changes.
   - Treat the input as unknown: a field may be missing.
3. **Database.** Add a file to `server/migrations` with the next number. The rules are at the top of the first one: add columns with a
   default, never rebuild a table without the recipe there, and never change a file that was applied to real data or is on `main`: no
   database would notice, and every request would fail. `tests/build/migrations.test.ts` has the checksum of each file, and checks that
   existing rows get the same values as in step 2. Then add the field to `server/records/definitions.ts`; all SQL is made from it, and
   the compiler reports a field that is missing.
   - Removing a field: stop using it, and keep the column for at least one release.
   - A migration that changes titles, descriptions, notes or texts empties `search_progress` as well, so that the search sees it
     (`docs/database.md`).
   - A new table that is private or only derived from others goes into its list in `server/maintenance/tables.ts`, and into `NOT_INCLUDED` in
     `tools/backup/write.ts`. The user reads there what a backup leaves out.
4. **Creation.** Set the default in the `create…` operation.
5. **Tests.** `src/data/earlier-versions.test.ts` restores and imports data of every version. It fails until there is a backup of the new
   one: start the app (`npm run dev`), restore the newest file of `src/data/earlier-versions` in Settings, use what is new on one of
   its records, download a backup, and save it there as `version-<n>.zip`. Never change these files afterwards. If the migration
   changes the meaning of something, state in the test what must come out. `server/records/records.test.ts` stores and reads one record
   of every kind; add the new field there.
6. **Demo content.** Adjust `src/mock-data/generate.ts` if the field should be visible there.
7. **Version history.** A new field of a concept or question gets its name and its words in `src/features/history/fields.ts`. No test
   notices when that is forgotten.
8. **Programs and readable backups.** "Where a change goes" in `server/README.md` lists what the API, the search and assistants need, for
   a field and for a new kind of record, and what nothing reports. `tools/backup/pages/build-pages.ts`, if somebody who reads a backup
   without the app should see it.
9. **Documentation.** `docs/domain.md` when a rule changes.

The compiler also names every test that has a complete record. A new column of a table appears in all views that the user has saved; hide it
in them by the migration if it would disturb.

A **new kind of record** additionally needs: `COLLECTION_NAMES` and `Collections` in `src/domain/transaction.ts`, its schema, its place in
`PARENTS_FIRST` (`src/contract/stored.ts`), and a check in `src/domain/queries/integrity.ts` and `src/domain/operations/restoring.ts` if it
refers to other records, and its words in the trash (`src/features/history/describe-entry.ts`).

**Content that is loaded on demand** (like documents and drawings) goes into `CONTENT_TABLES` in `src/contract/stored.ts` instead. Follow
`drawings` through `src/data` and `server`: wire format, versions, snapshot, backup, merge, sync.

Saved filters are data as well. A new filter property needs its empty value and a migration of `savedViews` that adds it. The tables
would fill it in, but restoring a backup refuses views that lack a property.

An open tab can be older than the server. The version of the data format travels with every request, so an old tab is asked to reload;
what it had not saved is upgraded by step 2 then.
