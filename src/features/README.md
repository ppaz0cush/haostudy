# features

One folder per capability. Each has a README; read that one before changing the feature.

| Feature        | Purpose                                                                       |
| -------------- | ----------------------------------------------------------------------------- |
| `topics`       | Topic labels, picker and filter                                               |
| `documents`    | Rich-text editor and reader                                                   |
| `table-views`  | Complete table page with filters and saved views                              |
| `graph-canvas` | Canvas shared by boards and exploration                                       |
| `knowledge`    | Concepts, connections, side panel, quick creation                             |
| `questions`    | Question table, answers, recall rating, full attempts, practice session state |
| `boards`       | Boards arranged by hand                                                       |
| `exploration`  | Discovering connections across boards                                         |
| `revision`     | Topic pages, session builder, practice                                        |
| `history`      | Earlier versions of texts and fields, and the trash                           |
| `ai-activity`  | What AIs have changed, undoing it and bringing it back                        |
| `templates`    | What a new text can start with, and saving a text as that                     |
| `settings`     | Preferences, topics, kinds of connection, templates, data                     |
| `account`      | Password, signing in, computers and keys that have access                     |
| `connect`      | The page on which the user lets an AI in                                      |
| `open-tab`     | Tells an AI what the user sees, opens pages. Only on the own computer         |
| `welcome`      | The first screen, as long as there is no data                                 |

Which feature may import which is defined and enforced in `.dependency-cruiser.cjs`; `npm run boundaries:map`
draws the actual graph. Prefer a link (`src/navigation`) over an import. When one feature has to _show_ part
of another, export that component from its `index.ts` and add the dependency there.

## Inside a feature

- `index.ts` is what other features may use; `pages.ts` is what the router loads. Everything else is private.
- `*-actions.ts` holds changes made from the interface, with their wording and undo, and the menus that
  offer them. What can be done at two places is an action. A component that is the only place for a change may
  call `transact` itself, as `settings/ConnectionSettings.tsx` does, but always with an operation of the domain.
- `use-*.ts` holds view logic, `*.tsx` with a capital letter a component, `labels.ts` wording and colors.

## Examples

| To build …                             | Look at                                                           |
| -------------------------------------- | ----------------------------------------------------------------- |
| a table with filters and saved views   | `knowledge`: `ConceptTable.tsx`, `concept-table.tsx`              |
| the smallest one                       | `boards`: `BoardsPage.tsx`, `board-table.tsx`                     |
| a page and a side panel for one record | `knowledge`: `ConceptPage.tsx`, `ConceptPanel.tsx`                |
| a canvas                               | `exploration`, which is smaller than `boards`                     |
| a list that comes from the server      | `history/VersionBrowser.tsx`; a long one: `history/TrashPage.tsx` |
| a popover with a field                 | `openNewBoard` in `boards/board-actions.tsx`                      |
| a dialog                               | `account/NewKeyDialog.tsx`                                        |
| something the browser remembers        | `revision/practice-options.ts`                                    |

What is expected of everything new: [docs/ux.md](../../docs/ux.md#what-everything-new-has).
