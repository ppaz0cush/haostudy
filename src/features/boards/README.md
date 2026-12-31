# boards

Boards are arrangements made by hand. A board owns positions, sizes, shapes and colors; concepts and
connections belong to the workspace and appear on many boards.

A board can also be a **drawing** or a **mindmap**, which is a drawing in another format (`features/drawings/README.md`) (`Board.drawingIds`): free shapes, which can lead to a concept or question. The type is chosen when it is created, and never
changes. `BoardWorkspace.tsx` shows one or the other, and everything in the first table below is about graphs.

| Looking for                            | File                                                    |
| -------------------------------------- | ------------------------------------------------------- |
| The list of boards and its filters     | `BoardsPage.tsx`, `board-table.tsx`, `BoardFilters.tsx` |
| Canvas events and gestures             | `BoardWorkspace.tsx`                                    |
| What can be done, shared by all inputs | `use-board-commands.ts`                                 |
| Context menus on the canvas            | `board-menus.ts`                                        |
| Connecting a pair in a second way      | `another-connection-menu.ts`                            |
| Keyboard                               | `use-board-shortcuts.ts`                                |
| From data to nodes and lines           | `use-board-graph.ts`                                    |
| Highlighting and suggestions           | `board-view.ts`, `ViewBar.tsx`                          |
| What is in the clipboard               | `copied-concepts.ts`                                    |
| Changes to boards, `boardMenu`         | `board-actions.tsx`                                     |
| Deleting boards with their concepts    | `delete-boards.ts`, `DeleteBoardsDialog.tsx`            |
| Changes to what is on a board          | `node-actions.ts`                                       |
| Undo and redo                          | `board-history.ts`                                      |

| Of drawings                                       | File                 |
| ------------------------------------------------- | -------------------- |
| The page, and what happens when a shape is opened | `DrawnBoard.tsx`     |
| The bar at a selected shape                       | `LinkActions.tsx`    |
| Choosing or creating what a shape leads to        | `link-picker.tsx`    |
| Zoom and position, of both types                  | `board-viewports.ts` |
| What a mindmap needs of the knowledge             | `map-support.ts`     |

- **A link is the only thing that a drawing knows about the app**, and it is stored in the shape itself. Titles are looked up whenever they are shown.
  Nothing is embedded, and shapes do not lead to boards, so nothing can contain itself.
- **Arrows are only drawn.** They create no connection, and links are not connections either.
- Undo while drawing is that of the canvas. It takes back a link, and never the concept that was created for it.
- **Frames** are nodes of the canvas as well (`isConceptNode` tells them apart), and concepts in them have them as their parent, so that they move
  along while dragging. React Flow counts their position from the corner of the frame, and only on the canvas: use `positionOf` or `placesOf`, never
  `node.position`, for anything that is stored or compared. What is in which frame is decided in the domain (`docs/domain.md`).
- Focus, hiding and expanded suggestions are _temporary views_. They live in component state and never
  touch the stored layout, which is what makes "Back to board" exact.
- "Remove from board" keeps the concept, and so does "Delete board". "Delete everywhere" and "Delete board and its concepts…" do not.
- **Which concepts are only on a board is decided in the domain** (`onlyHere`), with what only the server knows about texts and drawings (`src/data/only-here.ts`). It is looked up again right before
  deleting, because something may have changed since the list was shown.
- Each board has its own undo history: pass `boardScope(board.id)` to `transact`. Undo on a board takes the newest step of
  this and the general history, because concepts are deleted and edited from boards, too. The list of boards only knows the general
  one, so what is changed there uses `APP_SCOPE`.
- Keys of the board use `outsidePanel`, so that they do nothing while the focus is in the side panel. Undo, redo and "Find on
  board" work there, too.
- Either concepts or one connection are selected. The selected connection only counts while it is drawn: "Delete" deletes it
  everywhere.
- One gesture is one transaction, and so one undo step: `placeWithin` is for placing a concept as a part of something else.
- Copying goes through the `copy` and `paste` events of the browser (`useClipboard`), because everything else asks for a permission. Where
  pasted concepts go is decided by `pasteConcepts` in the domain.
- Zoom and position are remembered per board on this device only.

Spec: `openspec/specs/boards`. Tests: `tests/e2e/boards.spec.ts`, `tests/e2e/copying.spec.ts`, `tests/e2e/drawn-boards.spec.ts`, `tests/e2e/deleting-boards.spec.ts`; `drawn-boards.test.ts` in `src/data` and
`server/boards` (what belongs together stays together).
