---
name: release
description: Publish HaoStudy on Cloudflare, go back to an earlier version, restore the production database, or find out why a release or the published app fails. Use for everything that touches production.
---

# Release and repair

Read [docs/deployment.md](../../../docs/deployment.md) first: the setup, and what the user does. Production is the user's real data, so
**start, approve, go back or restore only what the user has asked for in this conversation.** Never deploy from a computer with
`wrangler deploy`: only the workflow makes the backup and the checks. Never print a key, the output of an export, or content of the database.

## Before a release

1. `npm run check`, `npm run test:e2e`, and `npm run test:perf` when tables, boards, the editor or the data layer have changed.
2. New files in `server/migrations`? Every one has to leave room for the version that runs now ([database.md](../../../docs/database.md)).
   `npx vitest run --project server` and `npx vitest run tests/build/migrations.test.ts` apply them to an empty database and to one with data.
3. The settings that a build needs, without the internet: `npm run build && npx wrangler deploy --dry-run --config dist/haostudy/wrangler.json`.
4. The commit has to be on `main`, pushed as the last one of a push, and its _Check_ has to be green. Pushing needs the word of the user.

## Releasing

`gh workflow run deploy.yml --ref main -f commit=<commit>`, then the user approves it in GitHub. In a private repository there is no approval:
add `-f confirmed=true` only after asking the user. `gh run watch` follows it, and the summary of the run says what was done.

| It stopped at          | What is true now                             | What to do                                                |
| ---------------------- | -------------------------------------------- | --------------------------------------------------------- |
| May it be published?   | Nothing was changed                          | The message names what is missing                         |
| Settings, build        | Nothing was changed                          | The same                                                  |
| "Database is empty"    | Nothing was changed                          | The user corrects the secret `HAOSTUDY_DATABASE_ID`       |
| Backup                 | Nothing was changed                          | Close the app in all browsers, start again                |
| Migrations             | The version from before runs                 | See [When a migration fails](#when-a-migration-fails)     |
| Publishing             | The message says which version runs          | Start again, or go back                                   |
| Checking the published | The new version runs, and something is wrong | Look at what failed. When it matters to the user, go back |

Check any address by hand: `node tools/release/smoke-test.ts https://<address>`.

## Working with production by command

Needed for everything below. Sign in with `npx wrangler login`, which opens the browser of the user, and with `npx wrangler logout` at the end.
Work **in an empty folder outside of the project**: inside, Wrangler reads `wrangler.jsonc`, whose database id leads nowhere on purpose.

```bash
wrangler=$PWD/node_modules/.bin/wrangler   # in the project, for the pinned version
cd "$(mktemp -d)"
```

Wrangler answers its own questions with **yes** when it runs without a terminal. Ask the user before, not Wrangler.

**An earlier version of the app:** `$wrangler rollback <version> --name haostudy`. The page of the last release names the version.

**The database at an earlier moment,** at most seven days ago. Removes everything that was saved since:

```bash
$wrangler d1 time-travel info haostudy --timestamp 2026-12-25T10:00:00Z   # in UTC; names the bookmark
$wrangler d1 time-travel restore haostudy --bookmark <bookmark>           # prints the bookmark that undoes it: note it
```

Browsers notice that the database went back and load everything again.

**A stored backup,** as a new database next to the old one, which stays as it is:

```bash
$wrangler r2 object get haostudy-backups/before-release/<name>.sql.gz --remote --file backup.sql.gz
gunzip backup.sql.gz
$wrangler d1 create haostudy-restored
$wrangler d1 execute haostudy-restored --remote --file backup.sql
$wrangler d1 execute haostudy-restored --remote --command 'SELECT count(*) FROM concepts'
```

In the project, `npm run tool -- integrity --from <path>/backup.sql` looks for damage before. It misses the content of files, which is
in `haostudy-files` and not in the copy.

Then the user changes the secret `HAOSTUDY_DATABASE_ID` to the new id, also for the environment `backup`, and starts a release. Delete `backup.sql`
afterwards: it is everything the user knows. Delete the old database only when the user says so.

Do not use a plain `wrangler d1 export` as a backup. It damages texts that contain both a line break and the characters `\n`, which is
common in code, and cannot be read back when a document is long. `node tools/release/back-up.ts` copies correctly and proves it, with
the three settings of the workflow "Backup".

**Changing data with SQL** in production: [database.md](../../../docs/database.md) says what every browser needs to notice it. Back up before.

## When a migration fails

Read the message first. **"All migrations were applied, only the answer got lost":** start the release again, and change no file. The same when
it names a file, but the error above it is about the connection, the token or a daily limit. In all other cases:

1. Get the backup of this release as above, and look at it only on this computer.
2. Reproduce it: `npx wrangler d1 execute haostudy --local --persist-to <empty folder> --file backup.sql`, then
   `npx wrangler d1 migrations apply haostudy --local --persist-to <the same folder>`, both in the project.
3. Correct the file that the message names. It was never applied, so it may be changed. Files that were applied before it may not.
4. Add the kind of row that broke it to `tests/build/migrations.test.ts`, without the user's words. Delete the copy, and release again.

## Investigating the published app

- `curl https://<address>/api/v1/health`: version, database, and `dataVersion`.
- `$wrangler tail haostudy` shows requests while they happen, and the dashboard those of the last seven days. Every answer has the header
  `X-Request-Id`, and the entry in the logs the same as `requestId`.
- Violations of the security policy are in the console of the browser. Change `public/_headers` only with a scenario in
  `tests/e2e/security.spec.ts`, and make the exception as small as possible.
