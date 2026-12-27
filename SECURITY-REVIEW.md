# Security review

Two rounds by an independent agent on 2026-12-25: the server and the app first, then the fixes and the tools for backup and maintenance (commit
`baac5e6`). It read the code and tried single points in memory. No attack was carried out against a running app, and nothing was tried at
the real Cloudflare. HaoStudy was not published at that time.

**Result: 15 findings, 13 of them fixed.** 12 and 14 could cost the user his own words through the mistake of an agent. 11 and 13 were fixed on
2026-12-26, when the user decided to publish the app. The two that are open are about this computer and not about the published app: fix them
before a backup of somebody else is restored, or before somebody else gets an account on the computer.

| #   | Severity  | State    | Finding                                                                    | Where                                             | Confidence |
| --- | --------- | -------- | -------------------------------------------------------------------------- | ------------------------------------------------- | ---------- |
| 10  | 🟠 HIGH   | **open** | Checking or restoring the backup of somebody else runs any SQL in it       | `tools/backup/dump.ts`, `tools/backup/restore.ts` | 9/10       |
| 11  | 🟡 MEDIUM | fixed    | A key can read the stored form of the password                             | `server/maintenance/tables.ts`                    | 9/10       |
| 12  | 🟡 MEDIUM | fixed    | A key can remove all images, and the app cannot bring them back            | `server/workspaces/routes.ts`                     | 9/10       |
| 13  | ⚪ LOW    | fixed    | Old reservations still allow going over the storage limit                  | `server/files/files.ts`                           | 9/10       |
| 14  | ⚪ LOW    | fixed    | Fields that a key has overwritten are lost after 90 days                   | `server/history/retention.ts`                     | 9/10       |
| 15  | ⚪ LOW    | **open** | Other accounts on the computer may read the data folder                    | `tools/data/lock.ts`                              | 9/10       |
| 1   | 🟠 HIGH   | fixed    | A key could delete all knowledge for good                                  | `server/workspaces/routes.ts`                     | 9/10       |
| 2   | 🟡 MEDIUM | fixed    | A script in the picture of a drawing ran as the app                        | `src/features/drawings/picture.ts`                | 8/10       |
| 3   | 🟡 MEDIUM | fixed    | Anybody could keep the user from signing in                                | `server/auth/attempts.ts`                         | 9/10       |
| 4   | 🟡 MEDIUM | fixed    | Few sign-in attempts could use up the daily limit of the database          | `server/auth/attempts.ts`                         | 8/10       |
| 5   | 🟡 MEDIUM | fixed    | Uploads at the same moment could get past the storage limit and cost money | `server/files/files.ts`                           | 8/10       |
| 6   | ⚪ LOW    | fixed    | An AI assistant could read a password while it was typed                   | a file that does not exist any more               | 9/10       |
| 7   | ⚪ LOW    | fixed    | A key could be created without the password                                | `server/auth/routes.ts`                           | 9/10       |
| 8   | ⚪ LOW    | fixed    | Other servers on the same computer received the whole session              | `server/auth/access.ts`                           | 9/10       |
| 9   | ⚪ LOW    | fixed    | Images stayed in the browser after signing out                             | `server/files/files.ts`                           | 9/10       |

The fixes of the first round are in commit `13cbb1f`, with tests. Those of 11 to 14 are in the files that the table names.

## Until the open findings are fixed

- Use `verify`, `restore`, `compare` and every other command only with backups and SQL files that you have made yourself (10).
- Give a key only to programs that you trust with everything: it can read all that is written, and change it.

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

The sign-in of AIs (`server/connect`, `src/features/connect`) and their address (`server/ai`) are newer than this review. What they are meant to withstand, and how, is in
[server/connect](server/connect/README.md#what-protects-against-what).
