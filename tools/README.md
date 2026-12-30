# tools

Commands for running, inspecting and rescuing the app: `npm run tool -- <command>`. What they do and when to use them is in
[docs/maintenance.md](../docs/maintenance.md) and [docs/backup.md](../docs/backup.md); why they are built this way in
[decision 0011](../docs/decisions/0011-tools-and-data-on-this-computer.md).

| Path                   | Responsibility                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `cli.ts`, `program.ts` | The entry, the list of commands, help, `--json`, exit codes                                                                              |
| `libraries.ts`         | Whether `node_modules` belongs to this version. `cli.ts` asks before it loads anything else                                              |
| `command.ts`           | What a command is. `Refusal` is an answer in plain words instead of an error                                                             |
| `commands/`            | One file for each command: options, help and the text of the result                                                                      |
| `typescript.ts`        | `loadTypeScript` runs code of the app and the server in Node, so that no rule exists twice                                               |
| `ports.ts`             | The ports of the app and of development, and whether one is free                                                                         |
| `places.ts`            | Opens whatever `--from` names as a `Source`                                                                                              |
| `unfinished.ts`        | Removes copies and half files also when a command is interrupted                                                                         |
| `stored/`              | Reading: `source.ts` (what all places have in common), integrity, comparison, statistics, schema                                         |
| `versions/`            | What `npm start` does for the user's data: finished versions next to it, see below                                                       |
| `data/`                | The data folder: where things are, the lock, copies, migrations, and refusing to start with less data                                    |
| `backup/`              | The archive: writing, readable pages, SQL, checking, restoring, tidying up                                                               |
| `computer/`            | What the program around the running app does: the daily backup, updates. `plugin.ts` answers at `/computer`, `src/data/computer.ts` asks |
| `windows/`             | Starting from Windows, and together with it                                                                                              |
| `release/`             | Publishing at Cloudflare ([docs/deployment.md](../docs/deployment.md)). Independent of the rest                                          |

## Rules

- **Looking changes nothing.** Reading commands work on a copy that SQLite makes, because the app may be saving. Only `whileStopped`
  (`data/while-stopped.ts`) may write, and it refuses while the app runs.
- **Nothing is overwritten or repaired.** Data that is replaced is moved. A finding is reported, and a person decides.
- **Everything that is written is read back** and compared before it gets its final name.
- A new command is one file in `commands/` and one entry in `program.ts`. Its help is all that an agent reads, so say when to use it.
- A new table needs a comment above it in the migration (`schema` shows it), and a decision whether it is private
  (`server/maintenance/tables.ts`). Backups, comparison and statistics then find it by themselves.
- A new place for ids of files or drawings needs an entry in `stored/references.ts`, or `integrity` overlooks what is missing there. Whether
  something is unused does not depend on that: `stored/mentions.ts` searches every text in the database for the id. Files that no record has, only a table of its own such as `render_pages`, need a place in
  `findUsedFiles` (`stored/unused-files.ts`), or `clean-files` deletes them.
- Texts for people come from `text.ts` and `@/shared/lib/format`.

## Finished versions

Agents work in the folder from which the user starts the app, so nothing in it ever opens the user's data. `versions/start.ts` puts what is
committed on `main` into `~/.haostudy/versions/<commit>`, and that copy does everything else ([decision 0013](../docs/decisions/0013-finished-versions.md)).

| File           | Responsibility                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `start.ts`     | `npm start`: chooses the version, keeps it running, and changes to another one when the app asks for it |
| `run-tool.ts`  | Runs a command such as `restore` with the version in use                                                |
| `prepare.ts`   | Makes a version: code, libraries, app. It counts only after a complete start with a copy of the data    |
| `update.ts`    | In the running app: is there something new, prepare it, go back                                         |
| `databases.ts` | Copies the databases before a change of version, and brings them back when it fails                     |
| `project.ts`   | What Git says about the project                                                                         |
| `store.ts`     | Where versions are, and which one is in use                                                             |
| `run.ts`       | Runs Git and npm without what they inherit from whoever called                                          |

Two processes change a version together. The app (`update.ts`) prepares the new one, writes it into `in-use.json` with the one before as `previous`, and
ends. The launcher (`start.ts`) sees that, copies the databases, and starts the new one. As soon as that sends the message `IS_RUNNING`, `previous` is
taken out of the note. While it is there, the change is not finished: the next start tries the new version again, and undoes everything when that does not come up.

- **They run before any library is loaded,** like `cli.ts`. So they, and what they import, use nothing but Node and relative paths.
- **Another version may call this one, or be called by it.** `start --data … --port … --app … --trial`, the message `IS_RUNNING` and the layout of a
  version in `store.ts` must keep working. So must the answer at `/computer` (`src/contract/computer.ts`), because an open page can be newer or older than
  the program. Add to them, with a default for whoever does not know it, and never change them.

Tests are in `tests/tools` and take a few minutes: `npx vitest run --project tools tests/tools/<file>`. They use folders of their own, and
`HAOSTUDY_DATA` leads nowhere in them. `awkward-content.ts` has everything that a document can contain; add what is new.
`tests/e2e/own-computer.spec.ts` runs the real `npm start`.
