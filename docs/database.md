# What is stored

The user's data is in a database: a file of SQLite on his computer, or Cloudflare D1 when the app is published. `server/migrations` is its
complete history, as plain SQL with comments. How records map to tables is in `server/records/definitions.ts`, what they mean in
[domain.md](domain.md).

## Everything, and its version

Two numbers grow independently: the **migrations of the database** (files in `server/migrations`), and the **version of the data format**, which
says what a record looks like (`MIGRATIONS` in `src/contract/migrations.ts`).

| What                                                                                    | Where                                              | Its version                                     | An older one                                                                             | A newer one, after going back                   |
| --------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Records of all workspaces, pages of Render, settings, sessions, data that was put aside | Database, `state` in the folder of the data        | Table `d1_migrations`                           | The start copies the database, and then migrates it                                      | The start refuses                               |
| History, trash and AI activity                                                          | Tables `changes`, `content_versions`, `ai_changes` | `data_version` of each row                      | Stays as it was; the app upgrades what it shows                                          | The start has refused already                   |
| Images and other files                                                                  | `state`, under their SHA-256                       | None: they never change                         | -                                                                                        | -                                               |
| Copies from before updates, what `restore` has replaced                                 | `copies`, `replaced`                               | As the database                                 | `restore`; the next start migrates it                                                    | `restore` refuses                               |
| Backups                                                                                 | Where the user has put them                        | `schemaVersion` in `data.json`; `manifest.json` | The app upgrades it while it restores. The tool does too, or leaves it to the next start | Both refuse                                     |
| Requests of an open tab                                                                 | -                                                  | Header `X-HaoStudy-Data-Version`                | The server refuses, and the tab asks to be reloaded                                      | The same                                        |
| What a tab has not saved yet                                                            | `localStorage`, `haostudy:journal:…`               | `version` of each journal                       | Upgraded when the app is opened                                                          | Stays untouched until the newer version is back |
| Files that are not saved yet                                                            | IndexedDB `haostudy-unsaved`                       | None: a changed `Attachment` would need one     | -                                                                                        | -                                               |
| Copy of all records for a fast start                                                    | Cache `haostudy-copy`                              | `version`                                       | Ignored, and loaded again                                                                | Ignored, and loaded again                       |
| Preferences, columns of tables, the running practice                                    | `localStorage`, `haostudy:<name>`                  | `version`; that of the data format for tables   | Every value is checked when it is read. What does not fit gets its default               | The same                                        |
| Data of the version before the server (December 2026)                                   | IndexedDB `haostudy`                               | Data format × 10                                | Nothing reads it any more. Tag `before-server` does, and its backups open                | -                                               |

## What has to be true after a change

The compiler and `npm run check` name nearly every place that has to follow. What they do not name is said here.

- **Every backup and every database of an earlier version opens, with the same content.** `src/data/earlier-versions` has a backup of each version, which
  nobody changes afterwards. `src/data/earlier-versions.test.ts` and `tests/build/migrations.test.ts` use all of them, and fail until there is one of the new
  version. It is made from the newest one with the new app: use what is new on one record and leave everything else as it is, because the tests compare all versions with each other.

  ```bash
  npm run tool -- restore src/data/earlier-versions/<newest>.zip --data .tmp/example
  npm start -- --data .tmp/example                                      # asks for a new password
  npm run tool -- backup --from .tmp/example --to .tmp/example-backup   # becomes version-<n>-complete.zip
  ```

- **Both ways lead to the same result:** the SQL file for the database, and the entry in `MIGRATIONS` for backups, the history, the trash and what a tab had not
  saved before the update. The entry treats the old record as unknown: a field may be missing.
- **"Not set" is a value,** not a missing property. That goes for saved views as well: restoring refuses one that lacks the empty value of a filter, so the migration adds it. A new column
  appears in all of them, unless the migration hides it.
- **A number is used once.** A file that was applied and an entry that exists never change; `tests/build/migrations.test.ts` has the checksum of each file. When
  two branches have taken the same number, the one that is merged later takes the next for its SQL file, its entry in `MIGRATIONS` and its example, which it makes again from that of the
  other branch. Its worktree cannot open the data in `.wrangler/state` any more then, which are only demo content and can go.
- **What everybody should have from the beginning,** such as the first templates, comes from the migration: `INSERT` in the SQL file for the data that is there, and `adds` in its entry in
  `MIGRATIONS` for backups and new data, with the same fixed ids and dates. If the app added it at the start, it would come back after the user has deleted it.
- **A new table that is private, or only derived from others,** is named in `server/maintenance/tables.ts`. Everything else is in every backup and can be read by programs.
- **A new kind of record** begins with `Collections` in `src/domain/transaction.ts`, and names what it refers to in `src/domain/references.ts`. Undo, the trash, merging and restoring follow from
  there. One that belongs to another record goes together with it (the operation that deletes its owner, and `tests/tools/inspection.test.ts`, which does so by hand). What the search, programs
  and the trash need besides is in `server/README.md`. Complete examples: `git log --stat --grep 'feat(templates): keep'` and `--grep 'attempts at a question are stored'`.
- **Content that is only loaded when it is shown,** such as texts and drawings, is in `CONTENT_TABLES` (`src/contract/stored.ts`) instead.
- **A new kind of block** in a text needs no version: an app that does not know it shows the text without editing it, and loses nothing. So one that is given up only loses its entry in the menu.
  Tests ask for it in the editor, the reader and readable backups. They do not ask for its place in the menu (`block-types.ts`), how Markdown writes and reads it (`src/domain/document`), what
  programs are told (`server/documents/schema.ts`), an example in `tests/tools/awkward-content.ts`, and `NEUTRAL` in `src/domain/document/same-content.ts` when the default of a new property
  is not empty. One that contains code is treated like `codeBlock` wherever that is named: `src/domain/undoing/text-cut.ts` would cut it into sentences. One that consists of parts, such as a
  [diagram](decisions/0022-wiki-and-diagrams.md) (`src/domain/document/diagrams.ts`), has them as nested blocks, so that whatever goes through a text finds them, and
  the editor gets it packed as one block (`toEditor` in `src/features/documents/editor-schema.ts`).
- **Whoever reads a backup without the app** finds what is new in a topic, concept, question or template: `tests/tools/pages.test.ts` asks for it, but not for boards.
- **An open tab from before the update** cannot save in the old form. It is asked to reload, and what it had not saved is upgraded.

## Workspaces

Every record belongs to a workspace (`workspace_id`), and `workspaces.status` says what that is. There is one that is `current`, those that were put aside when a backup was restored are `kept`, and one that an import is
still filling is `importing`. The others have the same three with a word of their own (`STATUS_IN` in `server/workspaces/workspaces.ts`):

| Workspace                                       | Present         | Put aside    | Being filled      |
| ----------------------------------------------- | --------------- | ------------ | ----------------- |
| The main one                                    | `current`       | `kept`       | `importing`       |
| [Draft](decisions/0018-draft.md)                | `draft-current` | `draft-kept` | `draft-importing` |
| [The Wiki](decisions/0022-wiki-and-diagrams.md) | `current-wiki`  | `kept-wiki`  | `importing-wiki`  |
| [Tech](redesign/model.md#workspaces)            | `current-tech`  | `kept-tech`  | `importing-tech`  |
| [Life](redesign/model.md#workspaces)            | `current-life`  | `kept-life`  | `importing-life`  |

The word comes last since the Wiki, because the version from before it takes whatever ends with `current` and does not begin with `draft-` for the main workspace. With `wiki-current`, it could compare the kinds of
connection of Draft with those of the Wiki, which has none, and delete them.

- **A request is about one of them.** The code of the server only knows `'current'`, `'kept'` and `'importing'`, and for a request about another one than the main one these words mean its own (`server/workspaces/spaces.ts`). That is only true for statements
  that go through `env.DB`, so compare a status in TypeScript with `isCurrent` and its neighbors.
- **What has to see all** says so with `LIKE '%current%'` or `NOT LIKE '%importing%'`: the daily tidying, the files that are still needed, and every migration that changes records. One that names `'current'` would leave out all but the main one, and one with `'%current'` all since the Wiki.
- **Not separate** are settings, sessions, keys, and the content of files.
- **The kinds of connection** are in the main workspace and in Draft, and [have to be the same](decisions/0021-shared-kinds.md). `saveChanges` looks after that. Whoever changes `relationship_types` with SQL changes both.
- **The Wiki has none,** and no questions, boards and connections: the server refuses them (`isNeverInWiki` in `src/domain/spaces.ts`). What everybody should have from the beginning is therefore not always for the Wiki.
- **Tech and Life are to take the place of the other three** ([design](redesign/design.md)), and have none of their questions, boards, views, pages and templates. What only they have, the others refuse: `ONLY_IN_OLD` and `ONLY_IN_NEW` in `src/domain/spaces.ts`. Each has
  kinds of connection of its own. Such a workspace says what it was converted from (`converted_from`), and with which revision it began (`start_revision`).
- **The pages of [Render](decisions/0020-render.md)** belong to none. `render_pages` has them, no record knows them, and their HTML is among the files under its SHA-256.

## Tech and Life

`0022_one_model.sql` has all that only they need: the tables `fields`, `choices`, `folders`, `table_views` and `practice_results`, and columns in `concepts`, `topics` and `relationships`, which have their empty value in the other workspaces. What everybody
has from the beginning there is in the migration and in `src/domain/starting-records.ts`, which have to say the same: one is for the database, the other for a workspace that is emptied.

- **A new field of the user is no new column.** All values of a concept are in `concepts.field_values`, as JSON by the id of the field. An id in it can be that of a field or choice that was deleted, so it is no reference, and everything that reads it has to get along with that.
- **Nothing in the database insists** on the topic or folder above, the type of a concept and the concept of a result: two computers can delete one end and change the other. The app and the server repair what is left over (`src/domain/operations/restoring.ts`).
- **SQLite cannot compare texts without accents,** so the user's own texts are also in `search_texts.fields`, folded. `matchesTable` (`server/shared/table-filter.ts`) prepares them when a filter asks for words. When
  one asks where something is used, it returns the statements that bring `uses` up to date, which have to stand in front in the same batch.

## Migrations of the database

- Wrangler applies each file once, in the order of their numbers, completely or not at all, and notes it in the table `d1_migrations`.
- They only add: a table, a column with a default, what everybody should have from the beginning, or what saved views lack since there is a new filter
  (`0013_board_priority.sql`). That is instant and cannot lose anything. The next section says why.
- **Every value from before has to be there afterwards.** `tests/build/migrations.test.ts` looks at that with invented data of every version, and a release with a copy of the user's data, before the
  original is touched (`tools/release/try-migrations.ts`). What goes on purpose is named in the file: `-- loses: concept_references, questions.difficulty`.
- **A new table does not refer to an older one** (`REFERENCES`). The version before does not know it, and could not delete what it refers to. The same test names the few that do. What refers to something without that is named in `NOT_CHECKED` (`server/records/records.test.ts`), and
  only the rules in `src/domain` look after it.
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

An unused column costs nothing; a lost one cannot be brought back. There was one exception: the links of concepts and questions to other websites (`references`, until data format 13). Nobody had used
them, and the user wanted them gone everywhere, so format 14 takes them out of every record, backup and earlier version. Their tables stay, because the version before reads them (`UNUSED_LISTS` in
`server/records/definitions.ts`). They can go in two releases: one whose code does not mention them any more, and a later one whose migration drops them.

What works differently after going back is said [at the end](#after-going-back). How to do it: [on the website](deployment.md#going-back), [on the own computer](maintenance.md#going-back-when-an-update-was-bad).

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

## After going back

Nothing is lost by going back to an earlier version, and nearly everything is as before when the newer one is back. "Before 17" is a version whose data format is 16 or less.

| To a version before                     | What is different there                                                                                                                                                                                                       | With the newer version again                                                                                                                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tech and Life (`0022_one_model.sql`)    | Nothing leads to them or changes them. A tab that still shows one cannot save, and keeps what it has not saved. Their files stay, also after `clean-files`                                                                    | They are there again. The search prepares their texts once more                                                                                                                                                                                         |
| Mindmaps (20)                           | One in a text is a picture that cannot be changed. The page of a board that is one says that it cannot be shown, and the list calls it a drawing. A backup has all of them, but not which boards are mindmaps                 | They are as they were. A board that was deleted there and brought back is called a drawing in the list, and works like a mindmap                                                                                                                        |
| Diagrams in texts (2026-12-31)          | A text with one can be read, with its layers and notes one below the other, but not changed. “Undo all” of an AI job takes a diagram as one piece                                                                             | It is as it was                                                                                                                                                                                                                                         |
| The Wiki (`0019_wiki.sql`)              | Nothing leads to the Wiki or changes it. A tab that still shows it cannot save, and keeps what it has not saved. Its files stay, also after `clean-files`                                                                     | The Wiki is there again. The search prepares its texts once more                                                                                                                                                                                        |
| Dates in views, template topics (19)    | There is neither. A view that is about certain days shows all of them. Every view offers "Update view" although nothing was changed: leave it, because it saves the view without its days. A backup lacks both in `data.json` | A view that was not saved there still has its days. A template has its topics, except those that were deleted there (`template_topics` does not check whether they exist), and has none if it was deleted there and restored                            |
| Shared kinds of connection (2026-12-31) | Each workspace has its own again. What is changed in one stays there                                                                                                                                                          | Both are the same: of two versions, the one that was changed last. A kind that was deleted in one of them is there again                                                                                                                                |
| Render (`0018_render.sql`)              | There is no Render, and links to pages do not work. Do not run `clean-files` there: it takes the HTML of the pages for unused                                                                                                 | All pages are there again, with their links                                                                                                                                                                                                             |
| Cards in columns (18)                   | Every view is a table. "Update view" saves it as one                                                                                                                                                                          | A view that was not saved there still shows cards                                                                                                                                                                                                       |
| Draft (`0016_draft.sql`)                | Nothing leads to Draft or changes it. A tab that still shows it cannot save, and keeps what it has not saved                                                                                                                  | Draft is there again                                                                                                                                                                                                                                    |
| Boards that are drawings (17)           | They look like an empty graph. The database refuses to delete what is drawn (`board_drawings` refers to `drawings`), so "Empty trash" can fail. A backup has the drawings, but not which boards they are                      | A board that was deleted there and brought back has forgotten its drawing, which is in the trash as belonging to nothing                                                                                                                                |
| Frames on boards (16)                   | There are none, and everything is where it was. A backup lacks them in `data.json`                                                                                                                                            | They have what is still inside. Those of a board that was deleted there are left over and mean nothing, because `board_frames` does not check whether the board exists                                                                                  |
| Priority of boards (15)                 | It is not shown, and a board that is deleted and restored comes back with Low. A view of boards whose advanced filter asks for a priority cannot be opened or renamed: choose another view, or reload the page                | The view works again                                                                                                                                                                                                                                    |
| Links to other websites given up (14)   | A concept or question that was deleted in the meantime, also by an AI, cannot be restored                                                                                                                                     | It can be restored                                                                                                                                                                                                                                      |
| "All" as a saved view (13)              | The first view of each page is there twice                                                                                                                                                                                    | It is there once                                                                                                                                                                                                                                        |
| Pages (12)                              | The views of all pages are tabs of the main ones. A backup lacks the pages. Earlier data that has pages cannot be deleted                                                                                                     | What was deleted there and restored is on no page. The lists of what is on a page (`concept_subpages` and three more) do not check whether it exists, or that version could not delete it                                                               |
| AI activity (`0011_ai_activity.sql`)    | Nothing is noted, and earlier versions of texts are thinned out although a note needs them                                                                                                                                    | What was noted before can be undone. What programs have changed in between counts as changed by the user. A text whose earlier version is gone stays as it is, with this reason. Notes about what was deleted for good are removed by the daily tidying |
| Views of boards (11)                    | They are not shown, and a backup that has them can only be restored from 11 on                                                                                                                                                | They are there again                                                                                                                                                                                                                                    |
| The advanced filter (10)                | It is not shown, and "Update view" saves a view without its conditions                                                                                                                                                        | A view that was not saved there still has them                                                                                                                                                                                                          |
