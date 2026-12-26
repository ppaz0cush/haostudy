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

`npm start` serves the app at `http://localhost:5180` until Ctrl+C. Starting it a second time does no harm. After the project was
updated, it copies the database, updates it and builds the new version; when anything fails, the data stays as it was.

**From Windows:** open `\\wsl.localhost\<distribution>\<folder of the project>\tools\windows` in the Explorer;
`wslpath -w tools/windows` prints this address. Right-click `HaoStudy.cmd`, _Show more options, Send to, Desktop (create shortcut)_. A double-click
starts the app and opens it in the browser. Closing its window stops the app.

## Where the data is

In `~/.haostudy`, outside of the project, so that nothing that happens to the project touches it. `HAOSTUDY_DATA` names another folder.

| Path         | What                                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`      | The database and the files. Belongs to the app, never change anything in it                                                                                      |
| `backups`    | What `backup` writes, unless it is told otherwise                                                                                                                |
| `copies`     | The database from before each of the last five updates, without the files                                                                                        |
| `replaced`   | What was there before each `restore`. Delete it when you are sure                                                                                                |
| `app`        | The app as it was built last. Can be deleted at any time                                                                                                         |
| `errors.log` | Warnings and errors of the server with their time, also from before the last start. Above 1 MB, the next start renames it to `errors.log.1` and begins a new one |

To move to another computer, make a backup and restore it there. Data of a version from before December 2026 is not in this folder but in the
browser; the app offers to take it over when it is opened there.

## Variables

Nothing has to be set. An option such as `--port` or `--data` counts more than its variable.

| Variable                             | What it does                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `PORT`                               | Another port for `start` (5180) or `dev` (5181)                                                       |
| `HAOSTUDY_DATA`                      | Another data folder for `start` and all commands                                                      |
| `HAOSTUDY_KEY`                       | The key for reading a published app with `--from https://…`                                           |
| `VITEST_MAX_WORKERS`, `E2E_WORKERS`  | How many tests run at once, when others need the computer as well. Scenarios: 6 unless told           |
| `E2E_BUILD`                          | `keep` runs the scenarios with the build from before ([testing](testing.md#end-to-end-tests))         |
| `HISTORIES`, `SEED`, `WORD`, `DEBUG` | Tests of the data layer ([testing](testing.md#random-histories-of-the-data-layer))                    |
| `HAOSTUDY_STATE`                     | Set by `start` and `dev` to tell Vite where the data is. Never set it yourself                        |
| `X_LOCAL_OBSERVABILITY`              | `true` lets Cloudflare's runtime record every request again. Off, because nothing deletes the records |

Those of a release exist only at GitHub ([deployment](deployment.md#2-github)).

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
| An update went wrong                 | [Below](#going-back-to-the-version-before-an-update)                                                    |
| The app is slow, or a limit is close | `stats`                                                                                                 |
| "Something unexpected happened"      | `errors.log` in the folder of the data: the request, the message, and where in the code it happened     |
| The page is empty or fails           | The console of the browser, then _Download my data_ on the page itself                                  |

### It refuses to start

This protects the data: an app that starts with an empty database looks as if everything was lost. Nothing was changed.

- **"it would be empty although there is data":** the file of the database is named after `preview_database_id` in `wrangler.jsonc`, and that
  has changed. `git log -p wrangler.jsonc` shows what it was. Put it back. If that is not possible,
  `npm run tool -- restore <file from the message>` brings the data to where the app looks for it.
- **"none of its files can be found":** a part of the folder `state` is missing, for example after copying it. Bring back the whole folder, or
  restore a backup.
- **"These tables are not as this version needs them":** a migration was changed after it had been applied to this database, or somebody has
  changed the database by hand. `npm run tool -- migrations` names everything that is different, and `git log -p server/migrations` shows who
  has changed a file. Put the file back as it was, and make the change in a new one. If no file was changed, bring back the newest copy or
  backup from before.
- **"written by a newer version":** use the newer version of the project again. Only if that is not possible, go back as
  [below](#going-back-to-the-version-before-an-update).
- **"is in use" or "is using http://localhost:5180":** the app or a command is still running. `health` says whether it answers, and
  `ss -ltnp 'sport = :5180'` which program it is.
- **"bad option" or "Unknown file extension .ts":** this terminal finds a Node.js that is too old. The README says which one is needed.
- **Building fails:** the message says why.

### The database is damaged

Usually a disk or a sudden end of the computer.

1. Stop the app, and copy everything: `cp -a ~/.haostudy ~/haostudy-damaged`.
2. Find the newest good state: the archives in `backups` and in the folder of the automatic copies (`npm run tool -- verify <backup>`), and the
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

### Going back to the version before an update

What was written since the update is not in the copy from before it. Make a backup first.

```bash
npm run tool -- backup
git switch --detach <commit of the version before>
npm ci
npm run tool -- restore ~/.haostudy/copies/<date>-before-<migration>.sqlite
npm start
```

## Rules for agents

- The folder `~/.haostudy` and port 5180 are the user's real data. Look at it with the commands above only when the user asks for it. For
  trying things out, use `npm run dev`, or `--data <new folder>` and `--port`.
- Never change the database with SQL while the app runs. When it has to be, [database.md](database.md#changing-data-with-sql) says what
  every open tab needs to notice it.
- To look at the data with SQL, use a copy: `npm run tool -- backup`, and `database.sql` in it.
