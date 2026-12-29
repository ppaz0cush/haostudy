# boards

Boards are arrangements made by hand. A board owns positions, sizes, shapes and colors; concepts and
connections belong to the workspace and appear on many boards.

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
| Changes to stored data, `boardMenu`    | `board-actions.tsx`                                     |
| Undo and redo                          | `board-history.ts`                                      |

- **Frames** are nodes of the canvas as well (`isConceptNode` tells them apart), and concepts in them have them as their parent, so that they move
  along while dragging. React Flow counts their position from the corner of the frame, and only on the canvas: use `positionOf` or `placesOf`, never
  `node.position`, for anything that is stored or compared. What is in which frame is decided in the domain (`docs/domain.md`).
- Focus, hiding and expanded suggestions are _temporary views_. They live in component state and never
  touch the stored layout, which is what makes "Back to board" exact.
- "Remove from board" keeps the concept. "Delete everywhere" is the only action that does not.
- Each board has its own undo history: pass `boardScope(board.id)` to `transact`. Undo on a board takes the newest step of
  this and the general history, because concepts are deleted and edited from boards, too. The list of boards only knows the general
  one, so what is changed there uses `APP_SCOPE`.
- Keys of the board use `outsidePanel`, so that they do nothing while the focus is in the side panel. Undo, redo and "Find on
  board" work there, too.
- Either concepts or one connection are selected. The selected connection only counts while it is drawn: "Delete" deletes it
  everywhere.
- One gesture is one transaction, and so one undo step: `placeWithin` is for placing a concept as a part of something else.
- Zoom and position are remembered per board on this device only.

Spec: `openspec/specs/boards`. Tests: `tests/e2e/boards.spec.ts`.
