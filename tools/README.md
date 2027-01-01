# tools

Commands for running the app on a computer, and for looking into, saving and comparing its data: `npm run tool -- <command>`. When to use them is in
[docs/maintenance.md](../docs/maintenance.md) and [docs/backup.md](../docs/backup.md).

| Path                   | Responsibility                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `cli.ts`, `program.ts` | The entry, the list of commands, help, `--json`, exit codes                                         |
| `libraries.ts`         | Whether `node_modules` belongs to this version. `cli.ts` asks before it loads anything else         |
| `command.ts`           | What a command is. `Refusal` is an answer in plain words instead of an error                        |
| `commands/`            | One file for each command: options, help and the text of the result                                 |
| `typescript.ts`        | `loadTypeScript` runs code of the app and the server in Node, so that no rule exists twice          |
| `ports.ts`             | The ports for `start` and `dev`, and whether one is free                                            |
| `places.ts`            | Opens whatever `--from` names as a `Source`                                                         |
| `unfinished.ts`        | Removes copies and half files also when a command is interrupted                                    |
| `stored/`              | Reading: `source.ts` (what all places have in common), integrity, comparison, statistics, schema    |
| `data/`                | A folder with data of the app on this computer: where things are, the lock, migrations, the runtime |
| `backup/`              | The archive: writing, readable pages, SQL, checking, restoring                                      |
| `release/`             | Publishing at Cloudflare ([docs/deployment.md](../docs/deployment.md)). Independent of the rest     |
| `heavy`                | One big command at a time for all worktrees on this computer: `tools/heavy npm run check`           |

## Rules

- **Looking changes nothing.** Reading commands work on a copy that SQLite makes, because the app may be saving.
- **Nothing is overwritten or repaired.** `restore` takes only a new folder. A finding is reported, and a person decides.
- **Everything that is written is read back** and compared before it gets its final name.
- **No folder is meant by itself.** Who calls a command names the data, so nobody works with other data by accident.
- A new command is one file in `commands/` and one entry in `program.ts`. Its help is all that an agent reads, so say when to use it.
- A new table needs a comment above it in the migration (`schema` shows it), and a decision whether it is private
  (`server/maintenance/tables.ts`). Backups, comparison and statistics then find it by themselves.
- A new place for ids of files or drawings needs an entry in `stored/references.ts`, or `integrity` overlooks what is missing there.
- Texts for people come from `text.ts` and `@/shared/lib/format`.

Tests are in `tests/tools` and take a few minutes: `npx vitest run --project tools tests/tools/<file>`. They use folders of their own. `awkward-content.ts` has
everything that a document can contain; add what is new.
