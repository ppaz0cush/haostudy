# features

One folder per capability. Each has a README; read that one before changing the feature.

| Feature        | Purpose                                                        |
| -------------- | -------------------------------------------------------------- |
| `topics`       | Topic labels, picker and filter                                |
| `documents`    | Rich-text editor and reader                                    |
| `table-views`  | Complete table page with filters and saved views               |
| `graph-canvas` | Canvas shared by boards and exploration                        |
| `knowledge`    | Concepts, connections, side panel, quick creation              |
| `questions`    | Question table, answers, recall rating, practice session state |
| `boards`       | Boards arranged by hand                                        |
| `exploration`  | Discovering connections across boards                          |
| `revision`     | Topic pages, session builder, practice                         |
| `history`      | Earlier versions of texts and fields, and the trash            |
| `settings`     | Preferences, topics, kinds of connection, data                 |
| `ai-access`    | Reading and navigation for AI assistants (MCP)                 |

Which feature may import which is defined and enforced in `.dependency-cruiser.cjs`; `npm run boundaries:map`
draws the actual graph. Prefer a link (`src/navigation`) over an import. When one feature has to _show_ part
of another, export that component from its `index.ts` and add the dependency there.

## Inside a feature

- `index.ts` is what other features may use; `pages.ts` is what the router loads. Everything else is private.
- `*-actions.ts` holds changes made from the interface, with their wording and undo, and the menus that
  offer them. Components call actions; they do not call `transact` themselves.
- `use-*.ts` holds view logic, `*.tsx` with a capital letter a component, `labels.ts` wording and colors.
