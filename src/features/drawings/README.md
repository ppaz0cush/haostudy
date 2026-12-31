# drawings

Drawings inside documents: the picture in the text, and the canvas that covers the app while drawing. And the canvas that is a part of the page: that of a board that is a drawing
(`features/boards/DrawnBoard.tsx`), and of a layer of a diagram (`features/reading/DiagramPane.tsx`).

| File                                       | Responsibility                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| `DrawingView.tsx`                          | The picture. Works without the drawing library                                  |
| `DrawingPicture.tsx`                       | The picture of any content, for example of an earlier version                   |
| `DrawingHost.tsx`                          | The full-screen dialog, mounted once in the app shell. Reserves the drawing     |
| `DrawingCanvas.tsx`, `collect-files.ts`    | What is in the dialog, and new images                                           |
| `DrawingOnPage.tsx`, `reserve.ts`          | The canvas on a page: only looking or drawing, reserved only for drawing        |
| `LinkBar.tsx`, `pasted-links.ts`           | What stands below selected shapes there, and links of shapes that are pasted    |
| `waiting-for-images.tsx`                   | Nobody leaves the page before a pasted image has arrived                        |
| `use-saved-drawing.ts`, `OtherVersion.tsx` | Saving, changes from elsewhere, and choosing a version, for both kinds          |
| `picture.ts`                               | Makes outdated pictures again, and adapts them to the dark theme                |
| `engine.ts`, `engines.ts`                  | What the app needs from a drawing library, and which library opens which format |
| `excalidraw/`                              | The only folder that knows Excalidraw                                           |

## Rules

- Documents store a drawing's id, never anything of the library. Storage is in `src/data/drawings.ts`.
- `content.scene` belongs to the engine. Nothing outside of its folder looks into it; `null` means empty. The server has a folder for
  Excalidraw as well, so that AIs know what is drawn: `server/drawings/excalidraw`.
- One tab draws at a time (`reserveDrawing`). It gives the drawing back once everything is saved. Drawing begins at once, also without a connection, because
  this is only between the tabs of one browser: what the server has in addition arrives a moment later.
- **What arrives from elsewhere is never drawn over.** The canvas takes it over once it is ready, and not while a text is open (`onWriting`), because Excalidraw writes its
  words over everything when it is closed. Until then, what is saved says what it is based on, and both versions stay.
- **Almost nothing may happen in every frame.** Excalidraw reports a change for each one while the canvas only moves. The user's screen shows 200 a second,
  which leaves 5 ms, and Excalidraw needs most of them. So what is selected is only looked up again when it has changed (`createDescriber`), only
  changed shapes are copied for saving (`copies.ts`), the view is stored when it rests, and long work waits until the browser has time
  (`src/shared/lib/when-idle.ts`). `tests/perf/drawing.spec.ts` measures it.
- The canvas appears only with everything that belongs to it, and closes only when a pasted image has arrived (`onBusy`). In both cases,
  something that the user has just drawn or pasted was lost before.
- Every drawing has an SVG for a light background with fonts and images inside, so it stays readable even without
  its engine. It is made when the canvas closes, and again whenever it does not fit to the content.
- **Nobody ever sees an old picture**, because it would be wrong after the drawing was changed elsewhere. When the server puts an earlier version back, it cannot make a picture, so
  it takes the old one away, and the first tab that shows the drawing makes a new one. Until then a tab says that it is being made, in the
  place of the last one.
- **On a page, the app decides what a click opens** while the user only looks (`elementAt` in `excalidraw/links.ts`). Excalidraw takes a canvas below 730 pixels for a
  phone, where only the small icon of a link can be clicked, and beside the open panel it is that narrow. In a frame with a link it would open that of the frame.
- On a page, keys belong to the canvas only while it has the focus. Ctrl+K, Ctrl+S and those of the sidebar always go to the app (`KEYS_OF_APP`).
- In a single drawing of a document, shapes get no link to the app: nobody offers it. On a board they lead to concepts and questions, and in a diagram also to headings of its text and to notes, with `/notes/<key>`. Such a link only means something in
  its diagram, so whoever shows the canvas says what becomes of it when shapes are pasted (`onPasteLinks`); without that, it goes (`keepPastedLinks`).
- The canvas is not part of the document's block, because an editor may replace its blocks at any time.

## Replacing Excalidraw

1. Add a folder that exports a `DrawingEngine`, a line in `engines.ts`, and the owner of the library in
   `.dependency-cruiser.cjs`.
2. Let `EMPTY_DRAWING` use the new format. Existing drawings still open in the old engine.
3. Let the server read the new format, too (`server/drawings`).
4. To get rid of the old one, convert its scenes in a migration, or keep showing the SVGs only.

Excalidraw is loaded when a canvas opens or a picture has to be made (2 MB). `vite.config.ts` serves its fonts, which
otherwise come from the internet. The pen and libraries are hidden in `excalidraw.css`, because there is no setting
for them.

Tests: `src/data/drawings.test.ts` (storage), `DrawingView.test.tsx` (never an old picture), `tests/e2e/drawings.spec.ts` (everything
visible), `tests/e2e/drawings-from-elsewhere.spec.ts` (what is drawn on another computer, in tabs that are open, and what an AI sees), `tests/e2e/drawn-boards.spec.ts`.
