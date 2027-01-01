# drawings

AIs read a drawing as text (`describeDrawing`), and programs as a flat list of what is on it (`describeContent`, `schema.ts`). They change none: [only the user draws](../../docs/decisions/0017-only-the-user-draws.md), in the app. What
is stored stays what Excalidraw writes.

| File or folder | Contains                                                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `drawings.ts`  | Reading                                                                                                                                |
| `describe.ts`  | Both forms, for every kind of drawing. It asks for the concepts and lines that the text names, as they are now                         |
| `telling.ts`   | How a node, an arrow and a note read, whichever kind of drawing they are on                                                            |
| `graph/`       | Knowledge graphs. The text also has the lines between the concepts and what is hidden, which are not stored in the drawing             |
| `mindmap/`     | Mindmaps, whose text is a list                                                                                                         |
| `excalidraw/`  | The only folder on the server that knows Excalidraw. Only here, the text says places, because nothing else tells what belongs together |

## Rules

- **Ids only where a tool needs them:** the text has those of concepts, and calls everything else by its words.
- **Nothing is dropped silently.** What the simple form cannot say is named in `more`, for example "dashed" or "4 points".
- **What a shape leads to** (`linkTo`) is stored as an address, as in texts, so that the canvas needs no format of its own.
- **No picture after an earlier version was put back.** Only a browser can make one. The old one goes away in the same step, so that nobody ever sees it, and the next tab that
  shows the drawing makes a new one (`src/features/drawings`).

After an update of Excalidraw, draw a shape with words and a connected arrow, and compare what is stored with `src/domain/excalidraw/elements.ts` and `excalidraw/elements.ts`. The tests have drawings from
`server/testing/scene.ts`, and `tests/e2e/drawings-from-elsewhere.spec.ts` opens them in the real one.
