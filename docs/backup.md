# Backups

A backup needs neither the app nor Cloudflare: any computer can open it, also in ten years. Copies that Cloudflare keeps are in [deployment.md](deployment.md#going-back), and do not survive the loss of the
account there.

| Way                               | What it is for                                      | Contains                                                            |
| --------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- |
| Settings, _Data and backup_       | Now and then, by himself. The sidebar reminds of it | All present data of this workspace, Tech or Life, with its files    |
| Render, _Download all HTML pages_ | The pages there, which the first one does not have  | Their HTML, titles and links                                        |
| `npm run tool -- backup`          | By an agent, when he wants one with the history     | [Everything](#what-is-in-it), except for [this](#what-is-not-in-it) |

**Backups from before Tech and Life (January 2027) are not opened any more.** Their texts can still be read: unpack the archive and open `index.html`, if it has one.

## A complete one

A key from _Settings, AI access_ (_Read only_ is enough), which is deleted afterwards:

```bash
read -rs HAOSTUDY_KEY && export HAOSTUDY_KEY     # paste the key; it does not appear
npm run tool -- backup --from https://<address> --to <folder>
```

The app can be in use meanwhile. The archive is restored on trial, once from SQL and once from JSON, and compared with the website before it gets its name. When something is not right, its name ends with
`-with-problems` and the exit code is 1. `npm run tool -- verify <backup>` repeats that for an old one.

The app does not know of it, so it goes on reminding him of one that he downloads himself. Put it where he finds it, and not only on one disk.

### What is in it

| In the archive                | What it is                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                  | Where to begin reading. Nothing has to be installed                                                                           |
| `tech`, `life`                | For each workspace: pages for a browser and as Markdown, and `data.json` with `files`, which is what Settings downloads there |
| `database.sql`, `other-files` | All data as SQL: also the pages of Render, earlier versions, the trash, data that was put aside, and settings                 |
| `manifest.json`               | What is in here, from which version, with the SHA-256 of every file                                                           |

### What is not in it

The password, the browsers that are signed in, the keys of programs, and attempts to sign in. A backup lies in more places than the app, and nobody should get in with it. What is restored asks for a new password.

**A backup is not encrypted.** Whoever has it can read everything.

## Restoring

**Only one thing is gone?** The trash and "Version history…" in the app bring it back, and nothing that was written since is lost. A backup replaces everything.

**In the app:** Settings, _Data and backup_, _Restore a backup_, once in Tech and once in Life. Each takes what was downloaded there, and its own part of a complete one. What was there before stays under _Earlier data_. The kinds of line are the same in both, so those of the backup that are missing come to the other one as well, and a wording that was changed later stays. _Add page_ in
Render takes what was downloaded there.

**With the history, on a computer,** for looking at it or for taking something out:

```bash
npm run tool -- restore <backup>.zip --data <new folder>
npm start -- --data <new folder>
```

It reads everything back and compares it before it is there, and never touches a folder that has data. With the history on the website, only its own copies can be brought back: [going back](deployment.md#going-back).

**When the backup is damaged,** `verify` says what is wrong. Try others first. Then:

- `restore --without-history` uses only the `data.json` of both workspaces, when `database.sql` cannot be read.
- `restore --despite-damage` restores what is left when files are damaged or missing, and lists them.
- `index.html` and the folders `files` can be read in any case.

## Reading one without the app

Unpack the archive and open `index.html`. For searching and counting, any program that knows SQLite:

```bash
sqlite3 haostudy.sqlite < database.sql
sqlite3 haostudy.sqlite "SELECT title, status FROM concepts ORDER BY title"
```

## How large, how long

One archive holds up to 4 GB, far more than texts will ever need (`npm run tool -- stats` shows the size of the files). Beyond that, it fails and says so. Making it takes longer than restoring it, because it is
restored on trial twice. With 7,500 texts and 500 images (530 MB), it took 9 minutes and 2.9 GB of memory.

**`wrangler d1 export` is no backup.** It damages texts that contain both a line break and the characters `\n`, which is common in code. The tools warn about such a file.
