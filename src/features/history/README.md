# history

Earlier versions of what still exists, and the trash for what does not.

| Looking for                                        | File                                                          |
| -------------------------------------------------- | ------------------------------------------------------------- |
| The dialog "Version history", opened from any menu | `HistoryHost.tsx`, `HistoryDialog.tsx`                        |
| Earlier texts and drawings, with a preview         | `TextHistory.tsx`, `DrawingHistory.tsx`, `VersionBrowser.tsx` |
| Earlier values of the other fields                 | `DetailHistory.tsx`, `field-history.ts`, `fields.ts`          |
| Who has written a version                          | `Writer.tsx`, for an AI with a link to what it has done       |
| Putting something back                             | `version-actions.ts`, `detail-actions.ts`                     |
| The page "Trash"                                   | `TrashPage.tsx`, `TrashRow.tsx`, `trash-actions.ts`           |
| How an entry of the trash is described             | `describe-entry.ts`                                           |

## Rules

- Nothing here decides what may come back. The server says what was deleted together (`server/history`), and the rules are those of
  undo, the same for the app and for AIs: `src/domain/undoing` and `src/domain/operations/restoring.ts`.
- Restoring is a normal change with Undo, and the present text becomes a version before it is replaced. Only "Delete for good" cannot
  be taken back, so it asks first, and only covers what the user has seen in the list (`revision`).
- **An earlier text comes with the drawings of its page as they were at that time**, in the preview and when it is restored: one step of the server (`restorePage` in
  `server/history/restoring/version.ts`), which one Undo takes back, and the history as well. Their time is the end of that text, so what was drawn after the last word belongs to it
  (`server/history/drawings-then.ts`). Versions of texts and of drawings are not kept at the same moments. When one is more than ten minutes off, or is gone, a sentence above the text says so.
- An overruled edit is stored as the whole record that the other computer wanted. `field-history.ts` shows only the fields in
  which it differed, otherwise old values would look like edits.
- A new field of a concept or question needs a line in `fields.ts`, so that its earlier values can be seen. The compiler asks for it.
- The dialog lies above the drawing canvas. A click on a picture in a preview therefore shows the versions of that drawing instead of
  opening it.

Where the data comes from: `src/data/history.ts`, `src/data/trash.ts` and `src/data/ownerless.ts`.

Spec: `openspec/specs/history`. Tests: `describe-entry.test.ts`, `field-history.test.ts`, `tests/e2e/history.spec.ts`, and for the rules
`src/data/trash.test.ts`, `src/data/history.test.ts` and `server/history`.
