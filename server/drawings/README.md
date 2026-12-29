# drawings

Programs and AIs read and change drawings as a flat list of boxes, words and arrows (`schema.ts`). What is stored stays what Excalidraw writes.

| File or folder | Contains                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------- |
| `drawings.ts`  | Reading                                                                                           |
| `change.ts`    | A new drawing, together with the text that shows it, and changing one                             |
| `excalidraw/`  | The only folder that knows Excalidraw: `describe.ts` for reading, `change.ts` for everything else |

`excalidraw/change.ts` works in this order: `remove.ts`, `write.ts` (what was sent), `fit.ts` (room for words), `arrange.ts` with `lanes.ts` (places),
`ends.ts` (where arrows touch), `words.ts` (places of words).

## Rules

- **No picture after a change.** Only a browser can make one. The old one goes away in the same step, so that nobody ever sees it, and the next tab that
  shows the drawing makes a new one (`src/features/drawings`).
- **What was not sent stays as it is**, letter by letter. Whoever sends back what was read changes nothing.
- **Everything moves together afterwards.** Words belong to their shape or arrow, and arrows to what they connect, as if the user had connected them.
- **Nothing is dropped silently.** What the simple form cannot say is named in `more`, for example "dashed" or "4 points".
- **The server cannot measure words.** It counts with wide characters (`words.ts`), so shapes are rather too large than too small.
- **What the user has placed stays there.** A drawing is only arranged as a whole when it still looks as the server has arranged it, or when `arrange` asks for it.
- **A link to a concept or question** (`linkTo`) is only possible in the drawing of a board. What is stored is the address, as in texts, so that the canvas
  needs no format of its own.
- **Whoever changes the drawing of a board changes the board**, so its date is the present one.
- **Computing time** decides how much is allowed (`MOST_ELEMENTS`, `MOST_ARRANGED`, `LARGEST`): Cloudflare gives 10 ms and is up to four times slower than a
  computer at home. Changing only a link costs as much as anything else: 2.7 ms at home for 200 shapes, 4.3 ms for 300.

Excalidraw itself cannot run here. After an update of it, compare what its canvas stores for a shape with words and a connected arrow with `elements.ts` and
`scene.ts`, and run `tests/e2e/drawings-by-ai.spec.ts`, where the real one opens and moves what was made here.
