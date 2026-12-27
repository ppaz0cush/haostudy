# drawings

Drawings inside documents: the picture in the text, and the canvas that covers the app while drawing.

| File                                    | Responsibility                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| `DrawingView.tsx`                       | The picture. Works without the drawing library                                  |
| `DrawingPicture.tsx`                    | The picture of any content, for example of an earlier version                   |
| `DrawingHost.tsx`                       | The full-screen dialog, mounted once in the app shell. Reserves the drawing     |
| `DrawingCanvas.tsx`, `collect-files.ts` | Saving while drawing, new images, and the choice between two versions           |
| `picture.ts`                            | Makes outdated pictures again, and adapts them to the dark theme                |
| `engine.ts`, `engines.ts`               | What the app needs from a drawing library, and which library opens which format |
| `excalidraw/`                           | The only folder that knows Excalidraw                                           |

## Rules

- Documents store a drawing's id, never anything of the library. Storage is in `src/data/drawings.ts`.
- `content.scene` belongs to the engine. Nothing outside of its folder looks into it; `null` means empty. The server has a folder for
  Excalidraw as well, so that AIs can draw: `server/drawings/excalidraw`.
- One tab draws at a time (`reserveDrawing`). It gives the drawing back once everything is saved.
- The canvas appears only with everything that belongs to it, and closes only when a pasted image has arrived (`onBusy`). In both cases,
  something that the user has just drawn or pasted was lost before.
- Every drawing has an SVG for a light background with fonts and images inside, so it stays readable even without
  its engine. It is made when the canvas closes, and again whenever it does not fit to the content.
- **Nobody ever sees an old picture**, because after a change by an AI it would be wrong. The server cannot draw, so its change takes
  the picture away, and the first tab that shows the drawing makes a new one. Until then a tab says that it is being made, in the
  place of the last one. The same goes for an earlier version that was put back.
- The canvas is not part of the document's block, because an editor may replace its blocks at any time.

## Replacing Excalidraw

1. Add a folder that exports a `DrawingEngine`, a line in `engines.ts`, and the owner of the library in
   `.dependency-cruiser.cjs`.
2. Let `EMPTY_DRAWING` use the new format. Existing drawings still open in the old engine.
3. Let the server write the new format, too (`server/drawings`).
4. To get rid of the old one, convert its scenes in a migration, or keep showing the SVGs only.

Excalidraw is loaded when a canvas opens or a picture has to be made (2 MB). `vite.config.ts` serves its fonts, which
otherwise come from the internet. The pen and libraries are hidden in `excalidraw.css`, because there is no setting
for them.

Tests: `src/data/drawings.test.ts` (storage), `DrawingView.test.tsx` (never an old picture), `tests/e2e/drawings.spec.ts` (everything
visible), `tests/e2e/drawings-by-ai.spec.ts` (what an AI makes and changes, in tabs that are open).
