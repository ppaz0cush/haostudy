# The database

SQLite, as Cloudflare D1 in production and in a local file otherwise. `server/migrations` is its complete history, as plain SQL. How
records map to tables is in `server/records/definitions.ts`.

## Rules for migrations

- A file that was released is never changed. A new one gets the next number and is applied once, in order, by Wrangler, which notes that in the
  table `d1_migrations`.
- Only add: a new table, or a column with a default. Both are instant and cannot lose anything. The next section says why.
- There is no `ON DELETE CASCADE`. Rebuilding a table would silently delete the rows that refer to it.
- Write `BEGIN` in a trigger in capitals. Cloudflare splits the file into statements by looking for exactly that word, so `begin` works
  everywhere else and fails only in production (cloudflare/workers-sdk#15314). `tests/build/migrations.test.ts` checks it.
- There is no CHECK for lists of allowed values such as statuses. The application checks them, because SQLite can only change a CHECK
  by rebuilding the table.
- Changing what records look like also needs a step for old backups. Follow `.agents/skills/change-data-model`.

## What is stored only grows

A bad update can be taken back without losing what was written since only if the program before understands what the new one has
stored. History and trash also keep old records with the names that their properties had. So:

| Change                    | What to do                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| Something new             | A property, table or kind of block with a value that means "not set"                                    |
| Another name              | Change the words that the user sees. The stored name stays                                              |
| Another meaning or values | A new property, which the migration fills from the old one. The old one stays as it is, and is not used |
| Not needed any more       | Do not show it any more. The property and its column stay, as `questions.difficulty` did                |

`tests/build/migrations.test.ts` refuses a migration that changes or removes something. An unused column costs nothing; a lost one cannot be
brought back. How to go back is in [maintenance.md](maintenance.md#going-back-when-an-update-was-bad).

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
what was changed past the server. Whoever does that also gives the workspace a new head, which makes every browser load everything
again. A migration that changes records needs that, too, unless it also raises the version of the data format:

```sql
UPDATE workspaces SET head = 'reason-and-date' WHERE status = 'current';
```

## When a migration fails

The page of the release names the file that failed. When it says that only the answer got lost, change no file and start the release again.

Nothing of the file that failed was applied. The app keeps running with the version before, because the new one is only deployed after its migrations.
Correct it, because it was never released then, and try again with a copy of the data first: `.agents/skills/release` has the commands.
`tests/build/migrations.test.ts` applies every new migration to tables with rows in them, before it comes that far.
