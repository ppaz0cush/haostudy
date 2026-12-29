# Running and repairing HaoStudy

Everything for the app on your own computer: starting it, looking into its data, and what to do when something is wrong. Backups have
[a page of their own](backup.md), and so does [the published app](deployment.md).

## Commands

`npm run tool -- <command>` in the folder of the project. `--help` explains each one.

| Command                 | When to use it                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| `start`                 | Every day, also as `npm start`                                                                    |
| `dev`                   | For developing, also as `npm run dev`. Has data of its own                                        |
| **Looking**             |                                                                                                   |
| `health`                | First, whenever something seems wrong. Takes seconds                                              |
| `integrity`             | Is anything damaged, missing or left over? Reads every record and every file                      |
| `stats`                 | How much is there, and how close are the limits?                                                  |
| `schema [table]`        | What do the tables and columns mean?                                                              |
| `migrations`            | Before an update: what would it do to this data? Tries it on a copy                               |
| `compare <one> <other>` | Do two databases or backups contain the same? Proves that a migration changed only what it should |
| **Keeping**             |                                                                                                   |
| `backup`                | See [backup.md](backup.md)                                                                        |
| `verify <backup>`       | Can this backup be restored?                                                                      |
| `restore <place>`       | Brings back a backup, a copy from before an update, or what a restore has replaced. App stopped   |
| `clean-files`           | Files take up too much space, see [below](#files-that-nothing-uses). App stopped                  |
| **Getting in**          |                                                                                                   |
| `password`              | The password was forgotten. App stopped                                                           |
| `create-key <name>`     | An agent needs a key, and nobody is there to make one in Settings. App stopped                    |

**Looking never changes anything, and works while the app runs.** No command repairs on its own: it says what it has found, and somebody
decides. "App stopped" means that the command refuses to work while the app runs, because the app could not save at that moment.

By default, the commands mean the user's data. `--from <place>` lets them look elsewhere: at another data folder (`.wrangler` for development), a
backup, a copy `.sqlite`, an export `.sql`, or `https://<address>` with a key in `HAOSTUDY_KEY`.

**For programs and agents:** `npm run --silent tool -- <command> --json`. The exit code is 0 when everything is fine, 1 when something is
wrong or different, and 2 when the command could not do its work.

## Starting the app

`npm start` serves the app at `http://localhost:5180` until Ctrl+C. Starting it a second time does no harm.

**Only finished versions open the user's data:** what is committed on the branch `main`. Whatever else is in the folder of the project, such as changes
that are not committed, another branch or half a merge, does not matter, and neither do its libraries. The start says so in one line. Commands that
open the user's data, such as `backup` and `restore`, run with the version in use as well.

`npm start -- --data <another folder>` is for trying something out: it uses the project exactly as it is at this moment.

**A new version waits for a click.** `npm start` starts the version that was used last. While it runs, it looks at `main` every five minutes, and
whenever its tab is opened again. It offers what is new in the sidebar and in Settings, _Updates_, with the subjects of the commits that begin with
`feat` or `fix`. After the click:

1. The new version is prepared next to the running one, and has to start once with a copy of the databases, including the migrations.
2. The app stops, the databases are copied into the folder of the new version, and that one starts. This takes a few seconds. Open pages keep what is
   written meanwhile, and save it afterwards.
3. If anything fails before the new version answers, the version from before starts with the databases as they were, and the app says why. When the
   computer goes off in between, the next start goes on with the update, and knows the way back as well.

The version before stays on the disk. Settings, _Updates_, _Go back_ uses it again, as long as both versions store the same.

`npm start -- --update` uses the newest version right away. It is for the case that the app cannot show the button any more.

**An AI can look at the open page.** `http://localhost:5180/mcp` is for AIs what `/mcp` is on the website, with two tools more: `get_screen` tells what the user sees,
and `navigate` opens something for the user. They need HaoStudy in a browser on this computer. When an AI says that it is not open or suspended, a click into its
tab helps ([how it works](../server/README.md#open-tabs)).

**From Windows:** open `\\wsl.localhost\<distribution>\<folder of the project>\tools\windows` in the Explorer;
`wslpath -w tools/windows` prints this address. There are three files to double-click:

- `Start with Windows.cmd`, once: the app starts whenever the user signs in to Windows, without a window, and right away for the first time. All it does is put
  a shortcut into the _Startup_ folder of Windows, which runs `npm start` in this folder. Run it again when the project has moved.
- `Do not start with Windows.cmd` removes that shortcut. A running app goes on until the computer is turned off.
- `HaoStudy.cmd` starts the app only for now and opens it in the browser. Closing its window stops the app. Make a shortcut to it with _Show more options,
  Send to, Desktop_.

Nobody sees what an app without a window prints. When its page does not open, `HaoStudy.cmd` shows the reason. `fuser -k -TERM 5180/tcp` stops it, and
nothing is lost.

## Where the data is

In `~/.haostudy`, outside of the project, so that nothing that happens to the project touches it. `HAOSTUDY_DATA` names another folder.

| Path         | What                                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`      | The database and the files. Belongs to the app, never change anything in it                                                                                      |
| `backups`    | The backup of every day, and what `backup` writes, unless it is told otherwise. `daily-backup.json` next to it knows the second folder                           |
| `copies`     | The database from before each of the last five updates, without the files                                                                                        |
| `replaced`   | What was there before each `restore`, and what an update that failed has left. Delete it when you are sure                                                       |
| `versions`   | The finished versions of the app: the one in use and the one before, 1 GB. The next start makes one again when they are deleted                                  |
| `app`        | The app as it was built last by a start with `--data`. Can be deleted at any time                                                                                |
| `errors.log` | Warnings and errors of the server with their time, also from before the last start. Above 1 MB, the next start renames it to `errors.log.1` and begins a new one |

To move to another computer, make a backup and restore it there. Data of a version from before December 2026 is not in this folder but in the
browser; the app offers to take it over when it is opened there.

## Variables

Nothing has to be set. An option such as `--port` or `--data` counts more than its variable.

| Variable                             | What it does                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `PORT`                               | Another port for `start` (5180) or `dev` (5181, or the next one that is free)                         |
| `HAOSTUDY_DATA`                      | Another data folder for `start` and all commands                                                      |
| `HAOSTUDY_KEY`                       | The key for reading a published app with `--from https://…`                                           |
| `VITEST_MAX_WORKERS`, `E2E_WORKERS`  | How many tests run at once, when others need the computer as well. Scenarios: 6 unless told           |
| `E2E_BUILD`                          | `keep` runs the scenarios with the build from before ([testing](testing.md#end-to-end-tests))         |
| `HISTORIES`, `SEED`, `WORD`, `DEBUG` | Tests of the data layer ([random histories](../src/data/simulation/README.md))                        |
| `HAOSTUDY_STATE`                     | Set by `start` and `dev` to tell Vite where the data is. Never set it yourself                        |
| `X_LOCAL_OBSERVABILITY`              | `true` lets Cloudflare's runtime record every request again. Off, because nothing deletes the records |

Those of a release are at GitHub ([deployment](deployment-setup.md#the-environment-production)).

## Files that nothing uses

An image that is taken out of a text, or whose text is deleted for good, stays in the data: the app never deletes a file. `integrity` lists
such files. `clean-files` is the only command that deletes something, and it is careful:

- An earlier version of a text, the trash, data that was put aside by an import, and the databases in `copies` all count as use.
- Nobody else knows since when a file is not used, so the command notes it the first time and deletes nothing. When it runs again and that
  was more than 30 days ago, it lists the files and asks.
- A deleted file is then only in backups that were made before.

## When something is wrong

Begin with `npm run tool -- health`. Change nothing before there is a copy.

| What you see                         | What to do                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| The app does not start               | Read the message, then [below](#it-refuses-to-start)                                                    |
| "The database is damaged"            | [Below](#the-database-is-damaged)                                                                       |
| A text or a concept is gone          | The history and the trash in the app. Then `integrity`, and a backup: `compare` shows what is different |
| An image is missing                  | `integrity` names it. It may be in an older backup, in the folder `files`                               |
| The password was forgotten           | Stop the app, `npm run tool -- password`. All browsers have to sign in again; keys stay valid           |
| An update went wrong                 | [Below](#going-back-when-an-update-was-bad)                                                             |
| The app is slow, or a limit is close | `stats`                                                                                                 |
| "Something unexpected happened"      | `errors.log` in the folder of the data: the request, the message, and where in the code it happened     |
| The page is empty or fails           | The console of the browser, then _Download my data_ on the page itself                                  |

### It refuses to start

This protects the data: an app that starts with an empty database looks as if everything was lost. Nothing was changed.

- **"it would be empty although there is data":** if the file in the message is below `replaced`, a restore was stopped at its last step. Run it
  again, or bring back what was there before with `npm run tool -- restore <file from the message>`. Otherwise `preview_database_id` in
  `wrangler.jsonc` has changed, after which the file of the database is named. `git log -p wrangler.jsonc` shows what it was. Put it back. If
  that is not possible, the same command brings the data to where the app looks for it.
- **"none of its files can be found":** a part of the folder `state` is missing, for example after copying it. Bring back the whole folder, or
  restore a backup.
- **"These tables are not as this version needs them":** a migration was changed after it had been applied to this database, or somebody has
  changed the database by hand. `npm run tool -- migrations` names everything that is different, and `git log -p server/migrations` shows who
  has changed a file. Put the file back as it was, and make the change in a new one. If no file was changed, bring back the newest copy or
  backup from before.
- **"written by a newer version":** the project here lacks a migration that this data already has, usually because somebody went back with Git.
  `git log --all --oneline -- server/migrations/<file from the message>` finds the version that has it. Use that one, and take back what was
  bad as [below](#going-back-when-an-update-was-bad).
- **"is in use" or "is using http://localhost:5180":** the app or a command is still running. `health` says whether it answers, and
  `ss -ltnp 'sport = :5180'` which program it is.
- **"bad option" or "Unknown file extension .ts":** this terminal finds a Node.js that is too old. The README says which one is needed.
- **"The newest version cannot be used",** or in the app **"The new version cannot be used":** the app runs with the version from before, and the data is
  as it was. The message says what failed; in Settings, _Updates_, a button copies it. Correct it on `main`, and the app offers the result by itself. To
  try it without the user's data: `npm start -- --data <empty folder>`, which takes a free port.
- **"is still a version that cannot run on its own":** the branch `main` is from before December 2026. Merge the present state into it.

### The database is damaged

Usually a disk or a sudden end of the computer.

1. Stop the app, and copy everything: `cp -a ~/.haostudy ~/haostudy-damaged`.
2. Find the newest good state: the archives in `backups` and in the second folder (Settings, _Data and backup_) (`npm run tool -- verify <backup>`), and the
   databases in `copies` (`npm run tool -- integrity --from <copy>.sqlite`).
3. Bring it back: `npm run tool -- restore <backup or copy>`. A copy gets its files from the folder, where they still are.
4. Rescue what was written since then. The program `sqlite3` from [sqlite.org](https://sqlite.org/download.html) reads what is left; that of Ubuntu
   cannot.

   ```bash
   sqlite3 ~/haostudy-damaged/state/v3/d1/*/<long name>.sqlite .recover | sqlite3 rescued.sqlite
   npm run tool -- integrity --from rescued.sqlite                      # names what refers to something that is lost
   npm run tool -- compare ~/.haostudy rescued.sqlite --content         # what is newer or missing
   ```

   Add single texts in the app. Without any backup, `npm run tool -- restore rescued.sqlite` takes all of it.

### Going back when an update was bad

**The user does it himself** when the update has not changed what is stored: Settings, _Updates_, _Go back_. It takes a few seconds and
loses nothing. The app offers the next version as soon as there is one. The button is missing when there is a difference in:
`git diff --stat <version before> <version in use> -- server/migrations src/contract/migrations.ts`. Settings names both versions.

Then the mistake has to be taken back on `main`, and the user clicks _Update_. Nothing that was written since has to be lost: **take back what the
program does, and keep what it stores.** This is possible because stored data only grows ([database.md](database.md#what-is-stored-only-grows)).

```bash
npm run tool -- backup
git revert --no-commit <bad commit>
git checkout HEAD -- server/migrations server/records src/contract src/domain/entities src/domain/references.ts \
  src/domain/transaction.ts src/data/earlier-versions tests/build/migrations.test.ts
npm run typecheck      # names each other file that still needs the new property or kind of record: bring it back the same way
npm run check
```

- What the user has written into the new property stays stored, and is there again when the feature returns. Tabs that are still open save as usual.
- If one of these files also has the mistake itself, correct it by hand. Never remove a migration or lower a version: the app would not start.
- Of a new kind of block, take only the entry in the menu away (`src/features/documents/BlockMenu.tsx`). Without the block, the texts that have one
  could only be read.
- If the migration itself has written something wrong, correct it with another migration. The history (`changes.before`) and the
  copy from before the update have the old values.

**The last resort** is the database from before the update. Everything that was written since is missing then, except in `replaced` and in the backup.
Take back the whole update on `main`, with its migration. Then, while the app is stopped:

```bash
npm run tool -- backup
npm run tool -- restore ~/.haostudy/copies/<date>-before-<migration>.sqlite
npm start -- --update
```

## Rules for agents

- The folder `~/.haostudy` and port 5180 are the user's real data. Look at it with the commands above only when the user asks for it. For
  trying things out, use `npm run dev`, or `npm start -- --data <new folder>`. Both say at which address.
- Never change the database with SQL while the app runs. When it has to be, [database.md](database.md#changing-data-with-sql) says what
  every open tab needs to notice it.
- To look at the data with SQL, use a copy: `npm run tool -- backup`, and `database.sql` in it.
