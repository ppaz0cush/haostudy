# Security review

Two rounds by an independent agent on 2026-12-25: the server and the app first, then the fixes and the tools for backup and maintenance (commit
`baac5e6`). It read the code and tried single points in memory. No attack was carried out against a running app, and nothing was tried at
the real Cloudflare. HaoStudy was not published at that time.

**Result: 15 findings. 9 are from the first round and were fixed; one of those fixes has a gap (13). 6 are open.**

| #   | Severity  | State                | Finding                                                                    | Where                                             | Confidence |
| --- | --------- | -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------- | ---------- |
| 10  | 🟠 HIGH   | **open**             | Checking or restoring the backup of somebody else runs any SQL in it       | `tools/backup/dump.ts`, `tools/backup/restore.ts` | 9/10       |
| 11  | 🟡 MEDIUM | **open**             | A key can read the stored form of the password                             | `server/maintenance/tables.ts`                    | 9/10       |
| 12  | 🟡 MEDIUM | **open**             | A key can remove all images, and the app cannot bring them back            | `server/workspaces/routes.ts`                     | 9/10       |
| 13  | ⚪ LOW    | **open**             | Old reservations still allow going over the storage limit                  | `server/files/files.ts`                           | 9/10       |
| 14  | ⚪ LOW    | **open**             | Fields that a key has overwritten are lost after 90 days                   | `server/history/retention.ts`                     | 9/10       |
| 15  | ⚪ LOW    | **open**             | Other accounts on the computer may read the data folder                    | `tools/data/lock.ts`                              | 9/10       |
| 1   | 🟠 HIGH   | fixed                | A key could delete all knowledge for good                                  | `server/workspaces/routes.ts`                     | 9/10       |
| 2   | 🟡 MEDIUM | fixed                | A script in the picture of a drawing ran as the app                        | `src/features/drawings/picture.ts`                | 8/10       |
| 3   | 🟡 MEDIUM | fixed                | Anybody could keep the user from signing in                                | `server/auth/attempts.ts`                         | 9/10       |
| 4   | 🟡 MEDIUM | fixed                | Few sign-in attempts could use up the daily limit of the database          | `server/auth/attempts.ts`                         | 8/10       |
| 5   | 🟡 MEDIUM | fixed, except for 13 | Uploads at the same moment could get past the storage limit and cost money | `server/files/files.ts`                           | 8/10       |
| 6   | ⚪ LOW    | fixed                | An AI assistant could read a password while it was typed                   | `src/features/ai-access/describe-element.ts`      | 9/10       |
| 7   | ⚪ LOW    | fixed                | A key could be created without the password                                | `server/auth/routes.ts`                           | 9/10       |
| 8   | ⚪ LOW    | fixed                | Other servers on the same computer received the whole session              | `server/auth/access.ts`                           | 9/10       |
| 9   | ⚪ LOW    | fixed                | Images stayed in the browser after signing out                             | `server/files/files.ts`                           | 9/10       |

The fixes are in commit `13cbb1f`, with tests.

## Until the open findings are fixed

- Use `verify`, `restore`, `compare` and every other command only with backups and SQL files that you have made yourself (10).
- Give a key only to programs that you trust with everything, and have a recent backup before an agent works with one (11, 12, 14).
- [docs/api.md](docs/api.md) says that a program can delete nothing for good. Images (12) and overwritten fields (14) are exceptions.

## Open findings

### 10. A backup from somebody else can change any database of the user

`loadDump` executes `database.sql` of an archive, and also any `.sql` file, without restrictions. A prepared file can contain
`ATTACH '<path of the data folder>' AS x; DELETE FROM x.documents;`. It would run already with `verify`, which promises to change nothing. The attacker
has to guess the folder; the name of the file follows from the public code. `ATTACH` and `VACUUM INTO` can also create files.

A restored dump brings its own triggers as well, which can delete something later. A table called `Sessions` is not emptied like `sessions`, but the
server reads it. Both were confirmed in memory. The checksums do not help, because they come from the same archive, and the comparison
after restoring looks at rows and not at triggers.

_Suggested:_ deny `ATTACH` with `setAuthorizer` before the SQL runs (check that the oldest supported Node has it), and refuse to restore when tables, indexes
or triggers differ from what the applied migrations make. The same for `.sqlite` files.

### 11. A key can read the stored form of the password

`GET /backup/tables/{table}` compares the name with the list of private tables in exactly this spelling. SQLite ignores upper and lower case, so
`Credentials` passes the check and returns salt, rounds and verifier. Whoever has them can guess the password without any limit of attempts, and could
then delete for good. Confirmed with the SQLite of Node, not with D1.

_Suggested:_ accept only names that `sqlite_schema` contains in exactly this spelling, and then check the list.

### 12. A key can remove all images

`POST /workspaces/{id}/changes` accepts deleted or replaced `attachments` from a program. The trash and the history do not cover files. The change log
knows for 90 days which file belonged to which id, so until then somebody with access to the database can repair it, and afterwards only a backup.

_Suggested:_ `requireBrowser` on this route. Programs have routes of their own. Helpers of the tests may need the session of a browser.

### 13. Old reservations still allow going over the storage limit

`settleOldUploads` looks for uploads that are older than a day, but then deletes every reservation with the same checksum, also of an upload that is
running. A program with a key could prepare many old reservations and use them later to store more than 9 GB, which can cost money.

_Suggested:_ the same condition for the date in the `DELETE`.

### 14. Fields that a key has overwritten are lost after 90 days

Of concepts and questions, the state before the last change of each month stays; of topics, boards and connections, none. When an agent overwrites the same
field twice in a month, the words of the user are gone after 90 days. Texts are not affected: a version from each author stays.

_Suggested:_ do not thin out changes whose author is a key.

### 15. Other accounts on the computer may read the data folder

The first `npm start` creates `~/.haostudy` with the usual rights. Where home folders are open to others, they can copy the database without the password.

_Suggested:_ create it with `0o700`, and correct a folder that exists already.

## Smaller remarks

- A key can silence the reminder of a missing backup with a date in the future (`tools/backup/last-backup.ts`, the setting `last-backup.at`).
- A browser that is signed out from another one keeps its images in the cache.
- A program that takes the port of HaoStudy while the app is stopped can get both halves of the session. Only https would prevent that.
- Not confirmed: the id of a file becomes part of its path in a downloaded backup (`src/data/backup.ts`), and ids are not restricted to harmless
  characters. Common programs should refuse to unpack such a path.
- Anybody can use up the 100,000 free requests of a day at Cloudflare. Limits for that need a domain of one's own.

## Not covered

Settings at GitHub and Cloudflare, attacks against a running app, and most screens of the app, which were only searched for dangerous output.
