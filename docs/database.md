# What is stored

The user's data is in a database, Cloudflare D1 on the website and a file of SQLite on a computer, and its files are in a storage for objects (R2).
`server/migrations` is the complete history of the database, as plain SQL with comments. How records map to tables is in
`server/records/definitions.ts`, what they mean in [domain.md](domain.md).

It began anew with Tech and Life on 2027-01-01: `0001_tech_and_life.sql` is the whole database of that day, and **22** is the first version of the data format. Nothing reads
what was stored before. From here on, everything that was ever stored or downloaded has to open for good.

## Everything, and its version

Two numbers grow independently: the **migrations of the database** (files in `server/migrations`), and the **version of the data format**, which
says what a record looks like (`MIGRATIONS` in `src/contract/migrations.ts`).

| What                                                                                                   | Where                                                              | Its version                                     | An older one                                                                      | A newer one, after going back                   |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------- |
| Records of Tech and Life, what is public, pages of Render, settings, sessions, data that was put aside | Database                                                           | Table `d1_migrations`                           | Copied before it is migrated, by the release or when the app starts on a computer | On a computer, the start refuses                |
| History, trash and AI activity                                                                         | Tables `changes`, `content_versions`, `ai_changes`                 | `data_version` of each row                      | Stays as it was; the app upgrades what it shows                                   | As the database                                 |
| Images and other files                                                                                 | R2, under their SHA-256                                            | None: they never change                         | -                                                                                 | -                                               |
| Backups                                                                                                | Where the user has put them                                        | `schemaVersion` in `data.json`; `manifest.json` | Upgraded while it is restored                                                     | Refused                                         |
| Requests of an open tab                                                                                | -                                                                  | Header `X-HaoStudy-Data-Version`                | The server refuses, and the tab asks to be reloaded                               | The same                                        |
| What a tab has not saved yet                                                                           | `localStorage`, `haostudy:changes:…`                               | `version` of each journal                       | Upgraded when the app is opened                                                   | Stays untouched until the newer version is back |
| Files that are not saved yet                                                                           | IndexedDB `haostudy-unsaved-files`                                 | None: a changed `Attachment` would need one     | -                                                                                 | -                                               |
| Copy of all records for a fast start                                                                   | Cache `haostudy-copy`                                              | `version`                                       | Ignored, and loaded again                                                         | Ignored, and loaded again                       |
| Preferences and view state                                                                             | `localStorage`, `haostudy:<name>` or `haostudy:<workspace>:<name>` | `version`                                       | Every value is checked when it is read. What does not fit gets its default        | The same                                        |
| What the app before Tech and Life could not save                                                       | `localStorage` `haostudy:journal:…`, IndexedDB `haostudy-unsaved`  | -                                               | Offered as a download, and then thrown away (`src/data/from-before.ts`)           | -                                               |

## The tables

| Group                                       | Tables                                                                                                                                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tech and Life themselves                    | `workspaces`                                                                                                                                                                                                         |
| Records                                     | `concepts` with `concept_topics`, `documents`, `drawings`, `attachments`, `topics`, `relationships` (the lines) with `relationship_types`, `fields` with `choices`, `folders` with `table_views`, `practice_results` |
| History                                     | `changes`, `content_versions`                                                                                                                                                                                        |
| What AIs have done                          | `ai_jobs`, `ai_changes`                                                                                                                                                                                              |
| Derived from the records                    | `search_texts`, `search_progress`, `uses`, `uses_progress`                                                                                                                                                           |
| Files                                       | `files`, `files_total`, `uploads`                                                                                                                                                                                    |
| Settings and access                         | `settings`, `credentials`, `sessions`, `known_browsers`, `failed_sign_ins`, `remembered_answers`, `ai_tokens`                                                                                                        |
| [What is public](decisions/0027-sharing.md) | `public_links`: what is in it, everybody can open, and everything else is private                                                                                                                                    |
| [Render](decisions/0020-render.md)          | `render_pages`, which belong to no workspace, and `render_passes`, with which his browser opens private ones                                                                                                         |

- **A new field of the user is no new column.** All values of a concept are in `concepts.field_values`, as JSON by the id of the field. An id in it can be that of a field or choice that was deleted, so it is no reference, and everything that
  reads it has to get along with that.
- **Nothing in the database insists** on the topic or folder above and on the type of a concept: two computers can delete one end and change the other. The app and the server repair what is left over (`src/domain/operations/restoring.ts`).
- **SQLite cannot compare texts without accents,** so the user's own texts are also in `search_texts`, folded. `matchesTable` (`server/shared/table-filter.ts`) prepares them when a filter asks for words. When
  one asks where something is used, it returns the statements that bring `uses` up to date, which have to stand in front in the same batch.
- **What everybody has from the beginning** is in the migration and in `src/domain/starting-records.ts`, which have to say the same: one is for the database, the other for a workspace that is emptied.

### What it may cost

The [free plan](deployment.md#costs-and-limits) allows 100,000 written rows a day, 5 million read ones, and 10 ms of computing for each request.

- **A row costs one, and one more for each index that has it.** So there is only an index where a statement needs one, and a partial one (`WHERE … IS NOT NULL`) where most rows do without. Nearly all tables are `WITHOUT ROWID`, where the
  primary key costs nothing extra. An index can be added at any time, which writes each row of its table once.
- **Nothing is counted or searched by reading a whole table** in a request that comes often. What is asked all the time is kept ready (`files_total`, `uses`), and brought up to date with the log of changes.
- **Large values are the last column,** so that nobody reads past them.

## Workspaces

Every record belongs to a workspace (`workspace_id`), and `workspaces.status` says what that is. There is one that is `current`, those that were put aside when a backup was restored are `kept`, and one that an import is
still filling is `importing`. Those of Life have `-life` behind it (`STATUS_IN` in `server/workspaces/workspaces.ts`).

- **A request is about one of them.** The code of the server only knows `'current'`, `'kept'` and `'importing'`, and for a request about Life these words mean its own (`server/workspaces/spaces.ts`). That is only true for statements
  that go through `env.DB`, so compare a status in TypeScript with `isCurrent` and its neighbors.
- **What has to see both** says so with `LIKE '%current%'` or `NOT LIKE '%importing%'`: the daily tidying, the files that are still needed, and every migration that changes records. One that names `'current'` would leave out Life.
- **Not separate** are settings, sessions, keys, what is public, the pages of Render, and the content of files.
- **Only Tech has practice:** the server refuses results and what belongs to them in Life (`src/domain/spaces.ts`).
- **The kinds of line** are in both workspaces, and [have to be the same](decisions/0026-shared-kinds.md). `saveChanges` looks after that. Whoever changes `relationship_types` in another way, such as a migration, changes them in both. Where they differ, the next start of the app makes them the same.

## What has to be true after a change

The compiler and `npm run check` name nearly every place that has to follow. What they do not name is said here.

- **Every backup and every database of an earlier version opens, with the same content.** For that, `src/data/earlier-versions` has a small backup of each version, which nobody changes afterwards. Whoever raises the version makes the next
  one with the new app, from the newest: `restore` it into a folder, start the app with it once, use what is new on one record, leave everything else as it is, and make a `backup` with the tools.
- **Both ways lead to the same result:** the SQL file for the database, and the entry in `MIGRATIONS` for backups, the history, the trash and what a tab had not
  saved before the update. The entry treats the old record as unknown: a field may be missing.
- **"Not set" is a value,** not a missing property. That goes for what table views keep as JSON as well: restoring refuses a filter that lacks the empty value of something new, so the migration adds it.
- **A number is used once.** A file that was applied on the website and an entry that exists never change; `tests/build/migrations.test.ts` has the checksum of each file. When
  two branches have taken the same number, the one that is merged later takes the next for its SQL file, its entry in `MIGRATIONS` and its example. Its worktree cannot open the data in `.wrangler/state` any more then, which are only demo content
  and can go.
- **What everybody should have from the beginning** comes from a migration: `INSERT` in the SQL file for the data that is there, and `adds` in its entry in
  `MIGRATIONS` for backups and new data, with the same fixed ids and dates. If the app added it at the start, it would come back after the user has deleted it.
- **A new table that is private, or only derived from others,** is named in `server/maintenance/tables.ts`. Everything else is in every complete backup.
- **A new kind of record** begins with `Collections` in `src/domain/transaction.ts`, and names what it refers to in `src/domain/references.ts`. Undo, the trash, merging and restoring follow from
  there. One that belongs to another record goes together with it (the operation that deletes its owner). What the search, programs
  and the trash need besides is in `server/README.md`.
- **Content that is only loaded when it is shown,** such as texts and drawings, is in `CONTENT_TABLES` (`src/contract/stored.ts`) instead.
- **A new kind of block** in a text needs no version: an app that does not know it shows the text without editing it, and loses nothing. So one that is given up only loses its entry in the menu.
  Besides the editor, it needs its place in the menu (`block-types.ts`), how Markdown writes and reads it (`src/domain/document`), what
  programs are told (`server/documents/schema.ts`), an example in `tests/tools/awkward-content.ts`, and `NEUTRAL` in `src/domain/document/same-content.ts` when the default of a new property
  is not empty. One that contains code is treated like `codeBlock` wherever that is named: `src/domain/undoing/text-cut.ts` would cut it into sentences.
- **An open tab from before the update** cannot save in the old form. It is asked to reload, and what it had not saved is upgraded.

## Migrations of the database

- Wrangler applies each file once, in the order of their numbers, completely or not at all, and notes it in the table `d1_migrations`.
- They only add: a table, a column with a default, what everybody should have from the beginning, or what table views lack since there is a new filter. That is instant and cannot lose anything. The next section says why.
- **Every value from before has to be there afterwards.** A release tries it with a copy of the user's data, before the
  original is touched (`tools/release/try-migrations.ts`). What goes on purpose is named in the file: `-- loses: some_table, another_table.column`.
- **A new table does not refer to an older one** (`REFERENCES`). The version before does not know it, and could not delete what it refers to. What refers to something without that is named in `NOT_CHECKED` (`server/records/records.test.ts`), and
  only the rules in `src/domain` look after it. Those of the first migration may refer to each other, because there is no version before it.
- There is no `ON DELETE CASCADE`. Rebuilding a table would silently delete the rows that refer to it.
- There is no CHECK for lists of allowed values such as statuses. The application checks them, because SQLite can only change a CHECK by rebuilding the table.
- `BEGIN` in a trigger has to be in capitals. Cloudflare splits the file into statements by looking for exactly that word, so `begin` works everywhere else and
  fails only in production (cloudflare/workers-sdk#15314). The same test checks it.

## What is stored only grows

A bad update can be taken back without losing what was written since only if the program before understands what the new one has
stored. History and trash also keep old records with the names that their properties had. So:

| Change                    | What to do                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| Something new             | A property, table or kind of block with a value that means "not set"                                    |
| Another name              | Change the words that the user sees. The stored name stays, as lines are stored as `relationships`      |
| Another meaning or values | A new property, which the migration fills from the old one. The old one stays as it is, and is not used |
| Not needed any more       | Do not show it any more. The property and its column stay                                               |

An unused column costs nothing; a lost one cannot be brought back.

What works differently after going back is said [at the end](#after-going-back). How to do it: [going back](deployment.md#going-back).

## Rebuilding a table

This breaks the rule above, so it is only for a constraint or a key that is wrong, and the test has to be told. The way that most tools generate does not work here: D1 ignores
`PRAGMA foreign_keys = off`, and renaming a table that others refer to fails, also with `defer_foreign_keys`. This works, and was tried
with rows in all tables that refer to it:

```sql
PRAGMA defer_foreign_keys = on;
CREATE TABLE concepts_copy AS SELECT * FROM concepts;
DROP TABLE concepts;
CREATE TABLE concepts (...);            -- the final name from the beginning
INSERT INTO concepts SELECT ... FROM concepts_copy;
DROP TABLE concepts_copy;
-- and all indexes of the table again
```

All of it has to be in one migration file, which is applied completely or not at all. Triggers disappear with their table. The only ones are
those of `files`: empty `files_total` before the rows are inserted again.

## Changing data with SQL

Browsers keep a copy of all metadata and only ask for what the change log says (`src/data/server/copy.ts`), so they do not notice
what was changed past the server. Whoever does that also begins the log anew, which makes every browser load everything again. A new
head alone is not enough. A migration that changes records needs that, too, unless it also raises the version of the data format:

```sql
UPDATE workspaces SET head = 'reason-and-date', log_head = 'reason-and-date', log_revision = revision
WHERE status NOT LIKE '%importing%';   -- LOAD_AGAIN in server/workspaces/delta.ts
```

The search follows the same log, so it prepares all texts again as well.

## Derived tables

`search_texts`, `search_progress`, `uses` and `uses_progress` contain nothing of their own (`server/README.md`, "The search" and "Where a concept is used"). They can be emptied at any time, each pair together. Backups and comparisons
leave out what is in `DERIVED_TABLES` (`server/maintenance/tables.ts`), and `deleteWorkspace` empties it for data that is deleted. Such a
table has no references to others, because a version that does not know it would not empty it first.

## When a migration fails

Nothing of the file that failed was applied, and those before it stay.

**On a computer,** `npm run dev` and `npm start` say why, and do not start. Correct the file, because it was never applied, and start again.

**On the website,** the release names the file. When it says that only the answer got lost, change no file and start the release again.
The app keeps running with the version before, because the new one is only deployed after its migrations. [Publishing](deployment.md#when-a-migration-fails)
says how to look at it.

## After going back

Nothing is lost by going back to an earlier version, and nearly everything is as before when the newer one is back. Whoever adds something that is stored says here what the user would notice in between, and afterwards.

| To a version before | What is different there                                                                                                | With the newer version again                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Tech and Life       | Not possible: they have a database of their own, and the old one was deleted                                           | -                                                                                      |
| Other names (23)    | They are not shown, and nothing is found by them. A new concept can be called like one of them                         | They are there again. Where a name is taken by then, both keep it until he changes one |
| Mermaid             | A page with a diagram can be read and not be changed, and the diagram is a box that says so. Its code is not shown     | As it was                                                                              |
| Columns             | A page with columns can be read and not be changed. What is in them stands below each other, with a note that says so  | As it was                                                                              |
| One list of colors  | Words, blocks and cells in amber, teal and indigo look as if they had no color, and can be written in. Nothing is lost | As it was                                                                              |
