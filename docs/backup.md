# Backups

A backup is one archive with everything that you know. It needs neither the app nor Cloudflare: any computer can open it, also in ten years.
This page is about the data on your computer and about taking a published app home. Copies that Cloudflare keeps are in
[deployment.md](deployment.md).

| Way                          | What it is for                                     | Contains                                                                                          |
| ---------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Settings, _Data and backup_  | Now and then, and to move to another installation  | All present data and settings of the main workspace. In Draft and in the Wiki, only what is there |
| Render, _Download all pages_ | The pages there, which the first one does not have | Their HTML, titles and links                                                                      |
| [Every day](#every-day)      | By itself, while the app on your computer runs     | Everything, except for [this](#what-is-not-in-it)                                                 |
| `npm run tool -- backup`     | The same, whenever you want                        | The same                                                                                          |

A copy on the same disk does not survive the disk. Both put their archives next to the data (`~/.haostudy/backups`), so
[choose a second folder](#a-second-folder), or name another one: `npm run tool -- backup --to <folder>`.

## What is in it

| In the archive                                               | What it is                                                                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`, `concepts`, `questions`, `documents`, `boards` | Pages for reading, once for a browser and once as Markdown, with images and drawings. Of boards, only those that are drawings       |
| `data.json`, `files`                                         | All present data of the main workspace and the original files. This is what Settings downloads and restores                         |
| `database.sql`, `other-files`                                | All data as SQL: also Draft, the Wiki, the pages of Render, earlier versions, deleted things, data that was put aside, and settings |
| `manifest.json`                                              | What is in here, from which version, with the SHA-256 of every file                                                                 |

### What is not in it

The password, the browsers that are signed in, the keys of programs, and attempts to sign in. A backup lies in more places than the app, and
nobody should get in with it. An installation that is restored keeps its own password, and a new one asks for one.

**A backup is not encrypted.** Whoever has it can read everything.

## Restoring

**Only one thing is gone?** The trash and "Version history…" in the app bring it back, and nothing that was written since is lost. A backup replaces everything.

**In the app,** also in a published one: Settings, Data and backup, _Restore a backup_. It takes the archive of the command as well, but only the present
data out of it, without earlier versions, Draft, the Wiki and Render. What was there before stays under _Earlier data_. What was downloaded in Draft or in the Wiki is restored there, and _Add page_ in Render takes what was downloaded there.

**With the history, on this computer.** Stop the app first:

```bash
npm run tool -- restore <backup>.zip
npm start
```

It builds everything next to the data, reads all of it back and compares it, and only then puts it in its place. What was there
before is moved to `~/.haostudy/replaced` and never deleted; the message says how to bring it back.

**On a new computer:** follow the [README](../README.md) as far as `npm ci`, then the two commands above.

**With the history, in the published app:** an agent can do that, see [Going back](deployment.md#going-back).

### When the backup is damaged

`npm run tool -- verify <backup>` says what is wrong. Try the other backups first. Then:

- `--without-history` uses only `data.json`, when `database.sql` cannot be read.
- `--despite-damage` restores what is left when files are damaged or missing, and lists them.
- `index.html` and the folder `files` can be read in any case.

## Is a backup good?

The command restores every backup on trial, once from SQL and once from JSON, before the archive gets its name. When
something is not right, its name ends with `-with-problems` and the exit code is 1. `verify` repeats that for an old one. To compare a backup
with the present data: `npm run tool -- compare <backup>.zip ~/.haostudy`.

`npm run tool -- health` complains when the last backup is older than a week or no longer where it was, and the app does so in its sidebar.

## Every day

While the app runs, it makes a backup on every day on which something has changed: a few minutes after the start, and later when a new day has
begun. It is the same as that of the command, restored on trial, and made in the background with a low priority. The last one of each of 7 days, 5
weeks and 12 months stays, so expect up to 24 times the size of one. On days without the app nothing changes, so nothing has to be made.

Settings, _Data and backup_, shows when the last one was made and where it is. When one fails, the sidebar says so at once, and Settings names the
reason. The next attempt follows within an hour, or with _Try again_.

### A second folder

**Nothing is written anywhere else until you choose a folder,** because writing into your OneDrive needs your permission. Create one in the Explorer,
for example `OneDrive\HaoStudy`, only for this purpose, and do not share it. Copy its path into Settings, _Data and backup_, _Second folder_. The last
backup is copied there at once, and every further one afterwards. Older ones are tidied up in the same way; other files are left alone. When a drive
is missing, the app says so instead of writing somewhere else.

### How long it takes

Making one takes longer than restoring it, because it is restored on trial twice, once in the way of the app. With 5,000 questions, 7,500
texts and 500 images (530 MB) it took 9 minutes and 2.9 GB of memory on a computer that was busy with other work, and restoring it 1.5 minutes.

One archive holds up to 4 GB, far more than texts will ever need (`npm run tool -- stats` shows the size of the files). Beyond that, it
fails and says so.

### Another cloud, with rclone

[rclone](https://rclone.org) copies a folder to almost any storage. `rclone config` asks for the access and keeps it outside of the project. A
remote of the type `crypt` on top of it encrypts everything; without its password, the copies are worth nothing.

```bash
rclone sync ~/.haostudy/backups <remote>:HaoStudy --max-delete 5
```

`--max-delete 5` stops after five deleted files, in case the folder is empty by accident.

## The published app

Create a key under _Settings, AI access_ (_Read only_ is enough), and delete it afterwards:

```bash
read -rs HAOSTUDY_KEY && export HAOSTUDY_KEY     # paste the key; it does not appear
npm run tool -- backup --from https://<address>
```

This needs nothing from Cloudflare, only that the app runs. When it does not, use the copies in [deployment.md](deployment.md#going-back).

## Reading a backup without the app

Unpack the archive and open `index.html`. For searching and counting, any program that knows SQLite:

```bash
sqlite3 haostudy.sqlite < database.sql
sqlite3 haostudy.sqlite "SELECT title, description FROM concepts ORDER BY title"
```

## What is not a backup

- **Copying `~/.haostudy` while the app runs.** The latest changes are in a second file next to the database, and a copy can catch both in the
  middle of a change. Stop the app first, and then copy the whole folder.
- **`wrangler d1 export`** on its own. It damages texts that contain both a line break and the characters `\n`, which is common in code. The tools
  warn about such a file. When there is no other way: `--compatibility sqlite3_cli_only`.
