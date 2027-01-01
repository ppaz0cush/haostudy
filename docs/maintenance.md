# Running HaoStudy on a computer, and looking into its data

What the user has written is on [the website](deployment.md), and in [the backups](backup.md) that were made of it. On a computer, the app runs only for developing it and for
showing a version, with data of its own.

## Commands

`npm run tool -- <command>` in the folder of the project. `--help` explains each one.

| Command                 | When to use it                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| `dev`                   | For developing, also as `npm run dev`. Its data is in `.wrangler`                                 |
| `start`                 | For showing a version, also as `npm start`, see [below](#showing-a-version)                       |
| **Looking**             |                                                                                                   |
| `integrity`             | Is anything damaged, missing or left over? Reads every record and every file                      |
| `stats`                 | How much is there, and how close are the limits?                                                  |
| `schema [table]`        | What do the tables and columns mean?                                                              |
| `migrations`            | What would a new migration do to this data? Tries it on a copy                                    |
| `compare <one> <other>` | Do two databases or backups contain the same? Proves that a migration changed only what it should |
| **Keeping**             |                                                                                                   |
| `backup`                | Everything in one archive, see [backup.md](backup.md)                                             |
| `verify <backup>`       | Can this backup be restored?                                                                      |
| `restore <place>`       | Puts a backup into a new folder, which `start` can show                                           |
| **Trying out**          |                                                                                                   |
| `create-key <name>`     | A program or an AI needs a key for an app on this computer, and nobody is there to make one       |

**Looking never changes anything, and works while the app runs.** No command repairs on its own: it says what it has found, and somebody decides.

**Which data is meant has to be said,** with `--from <place>`: `https://<address>` with a key in `HAOSTUDY_KEY`, a backup, a folder with data such as `.wrangler`, or a database as `.sql`.

**For programs and agents:** `npm run --silent tool -- <command> --json`. The exit code is 0 when everything is fine, 1 when something is
wrong or different, and 2 when the command could not do its work.

## Showing a version

```bash
npm start -- --data <folder> --app <folder> --port <number>
```

It builds the app as for the website, serves it at `http://localhost:<number>` until Ctrl+C, and keeps everything that is written in the folder with the data. A new folder begins with nothing, and the app
asks for a password.

- **`--app`** is where the built app is. It is only built when this folder does not exist. So a version that somebody is looking at stays as it is while the code goes on, and another version is another folder,
  also with the same data. Without it, every start builds the app.
- **`--port`** can be left out. Then a free one is taken.
- Two at once need two folders with data. With an older version, the data of a newer one is refused, and nothing in it is changed.

## Variables

Nothing has to be set. An option counts more than its variable.

| Variable                             | What it does                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `PORT`                               | The port for `start` (otherwise a free one) or `dev` (otherwise 5181, or the next one that is free)   |
| `HAOSTUDY_KEY`                       | The key for reading the website with `--from https://…`                                               |
| `VITEST_MAX_WORKERS`, `E2E_WORKERS`  | How many tests run at once, when others need the computer as well. Scenarios: 6 unless told           |
| `E2E_BUILD`                          | `keep` runs the scenarios with the build from before ([testing](testing.md#end-to-end-tests))         |
| `HISTORIES`, `SEED`, `WORD`, `DEBUG` | Tests of the data layer ([random histories](../src/data/simulation/README.md))                        |
| `HAOSTUDY_STATE`                     | Set by `start` and `dev` to tell Vite where the data is. Never set it yourself                        |
| `X_LOCAL_OBSERVABILITY`              | `true` lets Cloudflare's runtime record every request again. Off, because nothing deletes the records |

Those of a release are at GitHub ([deployment](deployment-setup.md#the-environment-production)).

## When something is wrong

| What you see                                      | What to do                                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The website does not work                         | [Investigating problems](deployment.md#investigating-problems)                                                     |
| A text or a concept is gone                       | The history and the trash in the app. Then `integrity`, and a backup: `compare` shows what is different            |
| An image is missing                               | `integrity` names it. It may be in an older backup, in one of the folders `files`                                  |
| A limit is close                                  | `stats`                                                                                                            |
| The page is empty or fails                        | The console of the browser, then _Download my data_ on the page itself                                             |
| "These tables are not as this version needs them" | A migration was changed after it had been applied in this folder. When nothing in it is needed, delete its `state` |
| "was written by another version"                  | The data has a migration that this version does not know. Use that version, or another folder                      |
| "bad option" or "Unknown file extension .ts"      | This terminal finds a Node.js that is too old. The README says which one is needed                                 |

To look at data with SQL, use a copy: `npm run tool -- backup`, and `database.sql` in it. What changing it by SQL needs: [database.md](database.md#changing-data-with-sql).
