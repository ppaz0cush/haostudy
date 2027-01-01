# domain

What HaoStudy is about, in plain TypeScript: no React, no storage, no library. Everything else depends
on this folder; it depends on nothing.

| Folder        | Contains                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entities/`   | Types of everything that is stored, and the fixed vocabularies (statuses, priorities, colors)                                                      |
| `operations/` | Every change to the data. A function `(tx, …)` that keeps related records consistent                                                               |
| `queries/`    | Filters, words and passages, graph traversal, layouts, practice selection. Pure functions                                                          |
| `document/`   | Our rich-text format: Markdown in and out, plain text, the passage with some words, files, headings and diagrams with what can be changed in them  |
| `mindmap/`    | What is on a mindmap: its branches and lines, how they are stored, and lists of other programs                                                     |
| `graph/`      | The same for a knowledge graph, and what can be done with one: `changeGraph` with what `editing.ts`, `frames.ts`, `copying.ts` and `lines.ts` have |
| `excalidraw/` | What an element of Excalidraw says, leads to and has as a note, and how somebody else than Excalidraw changes one                                  |
| `notes/`      | What a note can have: reading, writing, its words, and turning it into the first blocks of a page. Where notes are in a text is in `document/`             |
| `undoing/`    | What taking back a change, or restoring from the trash, means when others have gone on since                                                       |

`drawn-nodes.ts` says what is on a drawing, whichever kind it is (`nodesIn`, `arrowsIn`). Whoever wants to know what a drawing leads to or says asks that, and not one of the kinds.

`references.ts` names every property with which a record refers to another one, and is the quickest way to see how the data belongs
together. `preferences.ts` has every choice in Settings with what applies until the user has chosen: the app, the server and AIs use the
same list. `spaces.ts` has the workspaces, their addresses, and what each of them does not have. `tables.ts` is the same for the tables: which columns, groupings and filters each has, and how it looks at first.

`Tx` (`transaction.ts`) is the only way operations touch data. The data layer implements it, which gives
every operation atomicity, undo and saving for free.

- A rule that must always hold goes into an operation, never into a component. See `docs/domain.md`.
- `forceLayout` and everything else here is deterministic. Pass `now` and `random` in where they matter.
- Tests sit next to the code and run in milliseconds: `npx vitest run src/domain`.
