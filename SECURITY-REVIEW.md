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

## Connecting AIs, 2026-12-27

An independent agent read how AIs and keys get in and what they may do: `server/connect`, `server/auth`, `server/ai`, `server/open-tab`, the page `/connect` and the settings (commit
`74306c1`, before anything of it was published). What is meant to protect them is in [server/connect](server/connect/README.md#what-protects-against-what).

**Result: 2 findings, both open.** The user decided on 2026-12-28 to publish without repairing them. It found no way in without the password, and no way from "Read only" to changing something.

| #   | Severity  | State    | Finding                                                                   | Where                                   | Confidence |
| --- | --------- | -------- | ------------------------------------------------------------------------- | --------------------------------------- | ---------- |
| 16  | 🟡 MEDIUM | **open** | A held Enter key or quick clicks can approve an AI that nobody has chosen | `src/features/connect/use-attention.ts` | 8/10       |
| 17  | ⚪ LOW    | **open** | On the own computer, an AI can read who else has access                   | `src/features/account`                  | 9/10       |

### 16. A held Enter key or quick clicks can approve an AI

"Connect" works only after half a second of using the window. Any key starts that time, also one that repeats because it is held, and further clicks do not start it again. A page that asks
the user to hold Enter can open `/connect` in a small window, with a way back to itself. When the browser fills in the saved password, the next repeat approves it. Whoever made the
page can then read everything until the user disconnects it. "Read only" is chosen at first, so he cannot change anything.

The attacker needs the address of the website, a password that the browser fills in by itself, and a user who holds the key or clicks quickly. It was confirmed with the real page in
Chromium, with the answer of the server replaced and the password filled in by a script, not with a password manager.

_Suggested:_ ignore keys that repeat, and let Enter and every click start the half second again.

### 17. On the own computer, an AI can read who else has access

The server keeps the list of browsers, AIs and keys for the user (`requireBrowser`). An AI that may only read can open `/settings/ai` or `/settings/account` with `navigate` and read the names and the last use
with `get_screen`. No tokens are shown there. The website does not have these two tools. This was found by reading, not by trying.

_Suggested:_ mark both lists with `data-private`, as the field for the password is.

### Smaller remarks

- A refresh token that was stolen and used within a day lives on beside the real one, without a warning. Disconnecting the AI ends both.
- After going back to the version before, a key could read the hashes in `ai_tokens` through the routes for a backup, and new keys could correct practice from the past again.

### Checked without a finding

The way back, "Cancel", codes and tokens, two requests at the same moment, metadata documents, other websites, guessing the password, every route that changes something, what is reserved for the user, what
strangers can store, logs, the connection of an open tab, and going back to the version before.

### Not covered here

The library that speaks the protocol. No test was run.

## Reading by AIs, and who may do what, 2026-12-27

Another independent agent read all of step 1 (commit `dacc58f`), now with the reading tools, and tried the doubtful points in the Workers runtime: every route as everybody who is not the user, 140 calls of
the tools with a comparison of all tables before and after, and 35 real secrets that were looked for in every answer.

**Result: 5 findings, all fixed** in `1e906f0`. No way in without the password, no way from "Read only" to a change, and no password, hash or token in any answer.

| #   | Severity  | State | Finding                                                                                            | Where                          |
| --- | --------- | ----- | -------------------------------------------------------------------------------------------------- | ------------------------------ |
| 18  | 🟡 MEDIUM | fixed | An AI that reads everything once uses up the 5 million rows of a day, and the app stops until 7:00 | `server/ai/things`             |
| 19  | ⚪ LOW    | fixed | Reading a text file of 2 MB needs more computing than the free plan allows                         | `server/ai/tools/file.ts`      |
| 20  | ⚪ LOW    | fixed | After going back to the version before, connections can neither be seen nor ended (now said there) | `docs/deployment.md`           |
| 21  | ⚪ LOW    | fixed | A future table with secrets would be given to every key, and no test would notice                  | `server/maintenance/tables.ts` |
| 22  | ⚪ LOW    | fixed | `fetch` answers a few odd addresses with an error                                                  | `server/ai/pages.ts`           |

Not covered: a published website, a real AI, and the page `/connect` in a browser.

## Writing by AIs, 2026-12-27

An independent agent read all of step 2 (commit `b7f8a97`), with one question above all others: can anything that the user has written get lost or leave his notes? It compared thousands of
random stories of AIs and the user who change the same things, and tried the doubtful ones in the Workers runtime and in a browser.

**Result: 11 findings, all fixed** before anything of it was published, except for the small ones that are named below. An AI that may only read cannot change anything, and no key or AI gets to
what is reserved for the user.

| #   | Severity  | State | Finding                                                                                              | Where                                |
| --- | --------- | ----- | ---------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 23  | 🟠 HIGH   | fixed | "Undo all" removes a part of the user's paragraph after an AI has split it, and does not say so      | `src/domain/undoing/text*.ts`        |
| 24  | 🟠 HIGH   | fixed | An image from another website, written by an AI, carries notes to strangers when the text is opened  | `server/documents/outside.ts`        |
| 25  | 🟡 MEDIUM | fixed | The same as 23 after a conflict that was solved in favor of the AI                                   | `src/domain/undoing/text*.ts`        |
| 26  | 🟡 MEDIUM | fixed | The same as 23 for a nested paragraph that an AI has moved                                           | `src/domain/undoing/text*.ts`        |
| 27  | 🟡 MEDIUM | fixed | Nobody sees which AI has undone a job, and recorded practice can disappear that way                  | `server/activity/undo.ts`            |
| 28  | 🟡 MEDIUM | fixed | A job that has created thousands of things is undone in one request, which Cloudflare could stop     | `src/domain/undoing/portions.ts`     |
| 29  | 🟡 MEDIUM | fixed | An AI replaces what the user has written since it has read it                                        | `server/ai/tools/saving.ts`          |
| 30  | 🟡 MEDIUM | fixed | Replacing a text with blocks drops colors and nested blocks without saying so                        | `server/documents/blocks.ts`         |
| 31  | 🟡 MEDIUM | fixed | Many small changes to one very long text fill the database                                           | `server/history/versions.ts`         |
| 32  | ⚪ LOW    | fixed | "Undone" is said although words of the AI are still there                                            | `src/domain/undoing/text-remains.ts` |
| 33  | ⚪ LOW    | fixed | A call that is on its way during "Undo all" goes into the job that was just undone, and more like it | `server/activity`, `server/ai/tools` |

23, 25 and 26 were tried again with the reviewer's own test: in 1,791 random undos, no word of the user was missing. Before, 17 of them had lost one. 28 is measured only on this computer: a job
that has created more than about 1,000 things may still need too much computing for one request at Cloudflare. Nothing is lost then, but "Undo all" does not get further.

What stays as it is: a key that may write can change every setting, also the date of the last backup (it is in "AI activity" and can be undone). Whoever works offline in something that an AI has made,
while the same job is undone on another computer, finds it in the trash. And the reminder of a missing backup starts with the first change that is made in the app, not with one of an AI.

## The repairs of writing, and step 3, 2026-12-28

A third independent agent checked the repairs above with tests of its own, and everything that step 3 adds: drawings, templates, saved views and restoring (commit `1eeefe8`). After the
repairs it checked again (`4fc1c0f`, `c7904c9`).

**Result: 10 findings.** None of them lost anything for good. In 153,864 random presses of "Undo all" and "Undo the rest" after the repairs, no sentence of the user with three words or more was missing.

| #   | Severity  | State    | Finding                                                                                                              | Where                                   |
| --- | --------- | -------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 34  | 🟠 HIGH   | fixed    | 23 was only half repaired: a sentence whose words are all somewhere else in the text could still go without a word   | `src/domain/undoing/text-rescue.ts`     |
| 35  | 🟡 MEDIUM | fixed    | `restore` puts an earlier text over what the user has written since the AI has looked                                | The tool `restore`                      |
| 36  | 🟡 MEDIUM | fixed    | A saved view with an enormous number of days keeps the page Questions from opening, also after "Undo all"            | `src/domain/queries/question-filter.ts` |
| 37  | ⚪ LOW    | fixed    | "Nothing stays" is said although a sentence of the AI is in another paragraph (a very rare case is left)             | `src/domain/undoing/text-remains.ts`    |
| 38  | ⚪ LOW    | accepted | What the user has undone, an AI can bring back with `restore`. It is told not to, and he sees it as a job of its own | The tool `restore`                      |
| 39  | ⚪ LOW    | fixed    | Changing a very large drawing needs more computing than the free plan allows                                         | Changing drawings                       |
| 40  | ⚪ LOW    | fixed    | "AI activity" says that it is too long ago to bring something back, when nothing was undone                          | `src/features/ai-activity/JobEntry.tsx` |
| 41  | ⚪ LOW    | **open** | The reminder of a missing backup can stay silent: when only AIs write, or when a key sets its date                   | `src/data/last-backup.ts`               |
| 42  | ⚪ LOW    | **open** | Reading one drawing looks through all texts, to say which one shows it                                               | `server/drawings/drawings.ts`           |
| 43  | ⚪ LOW    | fixed    | Undoing in a long note took twice the computing after 34 was repaired. It is faster now, but not tried at Cloudflare | `src/domain/undoing/text-passages.ts`   |

Not covered: the real Cloudflare.
