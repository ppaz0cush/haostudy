# drawings

Programs and AIs read drawings as a flat list of boxes, words and arrows (`schema.ts`). They change none: [only the user draws](../../docs/decisions/0017-only-the-user-draws.md), in the app. What
is stored stays what Excalidraw writes.

| File or folder | Contains                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------- |
| `drawings.ts`  | Reading                                                                                        |
| `excalidraw/`  | The only folder on the server that knows Excalidraw: `describe.ts` says what its elements show |
| `mindmap/`     | The same for mindmaps, which an AI gets as a list                                              |

## Rules

- **Nothing is dropped silently.** What the simple form cannot say is named in `more`, for example "dashed" or "4 points".
- **What a shape leads to** (`linkTo`) is stored as an address, as in texts, so that the canvas needs no format of its own.
- **No picture after an earlier version was put back.** Only a browser can make one. The old one goes away in the same step, so that nobody ever sees it, and the next tab that
  shows the drawing makes a new one (`src/features/drawings`).

After an update of Excalidraw, draw a shape with words and a connected arrow, and compare what is stored with `scene.ts` and `elements.ts`. The tests have drawings from
`server/testing/scene.ts`, and `tests/e2e/drawings-from-elsewhere.spec.ts` opens them in the real one.
