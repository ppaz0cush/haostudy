# The database

SQLite, as Cloudflare D1 in production and in a local file otherwise. `server/migrations` is its complete history, as plain SQL. How
records map to tables is in `server/records/definitions.ts`.

## Rules for migrations

- A file that was released is never changed. A new one gets the next number and is applied once, in order, by Wrangler, which notes that in the
  table `d1_migrations`.
- Prefer adding: a new table, or a column with a default. Both are instant and cannot lose anything.
- The version of the app that runs now has to work with the new database: it still runs while a release applies the migration, and
  again when the user goes back. So first stop using something, and remove its column or table one release later.
- There is no `ON DELETE CASCADE`. Rebuilding a table would silently delete the rows that refer to it.
- Write `BEGIN` in a trigger in capitals. Cloudflare splits the file into statements by looking for exactly that word, so `begin` works
  everywhere else and fails only in production (cloudflare/workers-sdk#15314). `tests/build/migrations.test.ts` checks it.
- There is no CHECK for lists of allowed values such as statuses. The application checks them, because SQLite can only change a CHECK
  by rebuilding the table.
- Changing what records look like also needs a step for old backups. Follow `.agents/skills/change-data-model`.

## Rebuilding a table

Changing a type, a constraint or a key needs a new table. The way that most tools generate does not work here: D1 ignores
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
WHERE status <> 'importing';   -- LOAD_AGAIN in server/workspaces/delta.ts
```

What the search has prepared comes from the same log. So empty `search_progress` as well when titles, descriptions, notes or texts were
changed; the next search prepares all of them again:

```sql
DELETE FROM search_progress;
```

## Derived tables

`search_texts` and `search_progress` contain nothing of their own (`server/README.md`, "The search"). They can be emptied at any time. Backups and comparisons
leave out what is in `DERIVED_TABLES` (`server/maintenance/tables.ts`), and `deleteWorkspace` empties it for data that is deleted. Such a
table has no references to others, because the version of the app before it does not know that it has to be emptied first.

## When a migration fails

The page of the release names the file that failed. When it says that only the answer got lost, change no file and start the release again.

Nothing of the file that failed was applied. The app keeps running with the version before, because the new one is only deployed after its migrations.
Correct it, because it was never released then, and try again with a copy of the data first: `.agents/skills/release` has the commands.
`tests/build/migrations.test.ts` applies every new migration to tables with rows in them, before it comes that far.
