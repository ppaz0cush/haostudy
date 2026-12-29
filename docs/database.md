# What is stored

The user's data is in a database: a file of SQLite on his computer, or Cloudflare D1 when the app is published. `server/migrations` is its
complete history, as plain SQL with comments. How records map to tables is in `server/records/definitions.ts`, what they mean in
[domain.md](domain.md).

## Everything, and its version

Two numbers grow independently: the **migrations of the database** (files in `server/migrations`), and the **version of the data format**, which
says what a record looks like (`MIGRATIONS` in `src/contract/migrations.ts`).

| What                                                                    | Where                                              | Its version                                     | An older one                                                                             | A newer one, after going back                   |
| ----------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Records of both workspaces, settings, sessions, data that was put aside | Database, `state` in the folder of the data        | Table `d1_migrations`                           | The start copies the database, and then migrates it                                      | The start refuses                               |
| History, trash and AI activity                                          | Tables `changes`, `content_versions`, `ai_changes` | `data_version` of each row                      | Stays as it was; the app upgrades what it shows                                          | The start has refused already                   |
| Images and other files                                                  | `state`, under their SHA-256                       | None: they never change                         | -                                                                                        | -                                               |
| Copies from before updates, what `restore` has replaced                 | `copies`, `replaced`                               | As the database                                 | `restore`; the next start migrates it                                                    | `restore` refuses                               |
| Backups                                                                 | Where the user has put them                        | `schemaVersion` in `data.json`; `manifest.json` | The app upgrades it while it restores. The tool does too, or leaves it to the next start | Both refuse                                     |
| Requests of an open tab                                                 | -                                                  | Header `X-HaoStudy-Data-Version`                | The server refuses, and the tab asks to be reloaded                                      | The same                                        |
| What a tab has not saved yet                                            | `localStorage`, `haostudy:journal:…`               | `version` of each journal                       | Upgraded when the app is opened                                                          | Stays untouched until the newer version is back |
| Files that are not saved yet                                            | IndexedDB `haostudy-unsaved`                       | None: a changed `Attachment` would need one     | -                                                                                        | -                                               |
| Copy of all records for a fast start                                    | Cache `haostudy-copy`                              | `version`                                       | Ignored, and loaded again                                                                | Ignored, and loaded again                       |
| Preferences, columns of tables, the running practice                    | `localStorage`, `haostudy:<name>`                  | `version`; that of the data format for tables   | Every value is checked when it is read. What does not fit gets its default               | The same                                        |
| Data of the version before the server (December 2026)                   | IndexedDB `haostudy`                               | Data format × 10                                | The app offers to take it over, and never changes it (`src/data/legacy`)                 | Refused                                         |

## What has to be true after a change

- **Every backup and every database of an earlier version opens, with the same content.** `src/data/earlier-versions` has a backup of each version, which
  nobody changes afterwards. `src/data/earlier-versions.test.ts` and `tests/build/migrations.test.ts` use all of them, and fail until there is one of the new
  version: the newest one, restored into an empty folder, opened with the new app to use what is new on one record, and saved again (`npm run tool` can do both).
- **Both ways lead to the same result:** the SQL file for the database, and the entry in `MIGRATIONS` for backups, the history, the trash and what a tab had not
  saved before the update. The entry treats the old record as unknown: a field may be missing.
- **"Not set" is a value,** not a missing property. That goes for saved views as well: restoring refuses one that lacks the empty value of a filter. A new column
  appears in all of them, unless the migration hides it.
- **A number is used once.** A file that was applied and an entry that exists never change; `tests/build/migrations.test.ts` has the checksum of each file. When
  two branches have taken the same number, the one that is merged later takes the next.
- **What everybody should have from the beginning,** such as the first templates, comes from the migration, with fixed ids and dates. Otherwise it would come back after
  the user has deleted it.
- **A new kind of record** names what it refers to in `src/domain/references.ts`. Undo, the trash, merging and restoring follow from there. What the search, programs
  and the trash need besides is in `server/README.md`. `templates` and `attempts` are complete examples (`git log --stat --grep 'feat(templates): keep'`).
- **A new kind of block** in a text needs no version: an app that does not know it shows the text without editing it, and loses nothing. Its place in the menu, in
  Markdown (`src/domain/document`), in readable backups (`tools/backup/pages`) and in the description for programs (`server/documents/schema.ts`) is not
  reported by any test.
- **Whoever reads a backup without the app** finds what is new in a topic, concept, question or template: `tests/tools/pages.test.ts` asks for it, but not for boards.
- **An open tab from before the update** cannot save in the old form. It is asked to reload, and what it had not saved is upgraded.

## Two workspaces

Every record belongs to a workspace (`workspace_id`), and `workspaces.status` says what that is. There is one that is `current`, those that were put aside when a backup was restored are `kept`, and one that an import is
still filling is `importing`. [Draft](decisions/0018-draft.md) has the same three with `draft-` in front.

- **A request is about one of both.** The code of the server only knows `'current'`, `'kept'` and `'importing'`, and for a request about Draft these words mean its own (`server/workspaces/draft.ts`). That is only true for statements
  that go through `env.DB`, so compare a status in TypeScript with `isCurrent` and its neighbors.
- **What has to see both** says so with `LIKE '%current'` or `NOT LIKE '%importing'`: the daily tidying, the files that are still needed, and every migration that changes records. One that names `'current'` would leave out Draft.
- **Not separate** are settings, sessions, keys, and the content of files.

## Migrations of the database

- Wrangler applies each file once, in the order of their numbers, completely or not at all, and notes it in the table `d1_migrations`.
- They only add: a table, a column with a default, what everybody should have from the beginning, or what saved views lack since there is a new filter
  (`0013_board_priority.sql`). That is instant and cannot lose anything. The next section says why.
- **Every value from before has to be there afterwards.** `tests/build/migrations.test.ts` looks at that with invented data of every version, and a release with a copy of the user's data, before the
  original is touched (`tools/release/try-migrations.ts`). What goes on purpose is named in the file: `-- loses: concept_references, questions.difficulty`.
- **A new table does not refer to an older one** (`REFERENCES`). The version before does not know it, and could not delete what it refers to. The same test names the few that do.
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
| Another name              | Change the words that the user sees. The stored name stays                                              |
| Another meaning or values | A new property, which the migration fills from the old one. The old one stays as it is, and is not used |
| Not needed any more       | Do not show it any more. The property and its column stay, as `questions.difficulty` did                |

The lists of what is on a page (`concept_subpages`, `question_subpages`, `board_subpages`, `saved_view_subpages`) do not check whether what they name exists, because the version before pages
(data format 11) could not delete one that is on a page otherwise. After going back to it, the views of all pages are tabs of the main ones, a backup that is
made there lacks the pages, what is deleted there and restored later is on none,
and earlier data that has pages cannot be deleted there.

After going back to data format 15, boards have no frames, and everything on them is where it was. The frames are there again with the newer version, with
what is still inside. Those of a board that was deleted in between are left over and mean nothing, because `board_frames` does not check whether the board exists. A backup that is made there lacks them in `data.json`.

After going back to data format 12, the first view of a page is there twice: the one that is built in there, and the saved "All".

The links of concepts and questions to other websites (`references`, until data format 13) are the one exception to the rule: nobody had used them, and the user wanted them gone
everywhere, so format 14 takes them out of every record, backup and earlier version. Their tables stay, because the version before reads them (`UNUSED_LISTS` in
`server/records/definitions.ts`). They can go in two releases: one whose code does not mention them any more, and a later one whose migration drops them. After going back to 13, a concept or question that was deleted in the meantime can only be restored once the newer version is
back, and the same is true for undoing such a deletion of an AI.

After going back to a version without AI activity (before `0011_ai_activity.sql`), nothing is noted there, and earlier versions of texts are thinned out although a note needs them. When the newer version is
back, what was noted before can still be undone. What programs have changed in between counts as changed by the user, and a text whose earlier version is gone stays as it is, with this reason.
What was deleted for good there still has its notes. The daily tidying of the newer version removes them, so that nobody can bring it back.

After going back to data format 14, boards keep their priority, although nothing shows it there. A board that is deleted and restored there comes back with Low. A view of
boards whose advanced filter asks for a priority cannot be opened or renamed there: choose another view, or reload the page. It works again with the newer version.

After going back to data format 16, a board that is a drawing looks like an empty graph. What is drawn stays: `board_drawings` refers to `drawings`, so the database itself
refuses to delete it, and "Empty trash" there can fail because of that. Everything is as before when the newer version is back, with one exception: a board that was deleted
there and brought back later has forgotten its drawing, which is then listed in the trash as belonging to nothing. A backup that is made there has the drawings, but not
which boards they are.

After going back to data format 17 without Draft (before `0016_draft.sql`), nothing leads to Draft, and nothing changes it. It is there again with the newer version. A tab that still shows it cannot save until then, and keeps what it has not saved.

An unused column costs nothing; a lost one cannot be brought back. Going back to before the advanced filter
(data format 9) leaves the conditions in the views, but that version does not show them, and "Update view" there saves a view without them. Views of boards (11) are not shown
before that version, and a backup that it makes with them can only be restored from version 11 on. How to go back: [on the website](deployment.md#going-back),
[on the own computer](maintenance.md#going-back-when-an-update-was-bad).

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
WHERE status NOT LIKE '%importing';   -- LOAD_AGAIN in server/workspaces/delta.ts
```

The search follows the same log, so it prepares all texts again as well.

## Derived tables

`search_texts` and `search_progress` contain nothing of their own (`server/README.md`, "The search"). They can be emptied at any time. Backups and comparisons
leave out what is in `DERIVED_TABLES` (`server/maintenance/tables.ts`), and `deleteWorkspace` empties it for data that is deleted. Such a
table has no references to others, because the version of the app before it does not know that it has to be emptied first.

## When a migration fails

Nothing of the file that failed was applied, and those before it stay.

**On the user's computer,** `npm start` says why, and does not start. When it was the disk or a sudden end, the next start goes on. When it is
the migration, correct the file, because it was never applied, and try it with a copy first: `npm run tool -- restore <backup> --data <empty folder>`,
then `npm start -- --data <that folder>`. The user is not affected: a new version is tried with a copy of the data first, and the version
before keeps running with the data as it was.

**On the website,** the release names the file. When it says that only the answer got lost, change no file and start the release again.
The app keeps running with the version before, because the new one is only deployed after its migrations. [Publishing](deployment.md#when-a-migration-fails)
says how to look at it.

`tests/build/migrations.test.ts` applies every new migration to tables with rows in them, before it comes that far.
