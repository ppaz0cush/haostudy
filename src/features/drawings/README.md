# drawings

Knowledge graphs, mindmaps and Excalidraw: the picture on a page, and the canvas on the full screen. Each lives on the page of one concept, as a block of its text.

| File or folder                             | Responsibility                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `DrawingView.tsx`                          | The picture on a page. Works without the drawing library                                                     |
| `DrawingPicture.tsx`                       | The picture of any content, for example of an earlier version                                                |
| `DrawingHost.tsx`                          | The full screen, mounted once in the app shell. Reserves the drawing (`reserve.ts`)                          |
| `use-addressed-drawing.ts`                 | `?drawing=` in the address says what is on the full screen                                                   |
| `DrawingCanvas.tsx`, `collect-files.ts`    | What is on the full screen, and new images                                                                   |
| `use-saved-drawing.ts`, `OtherVersion.tsx` | Saving, changes from elsewhere, and choosing a version                                                       |
| `picture.ts`, `picture-address.ts`         | Makes outdated pictures again, and adapts them to the dark theme                                             |
| `engine.ts`, `engines.ts`                  | What the app needs from a kind of drawing, and the list of all kinds                                         |
| `graph/`                                   | Knowledge graphs, [below](#knowledge-graphs)                                                                 |
| `mindmap/`                                 | Mindmaps, [below](#mindmaps)                                                                                 |
| `excalidraw/`                              | The only folder that knows Excalidraw                                                                        |
| `nodes/`                                   | What every node and arrow can be and have, whichever kind of drawing it is on: signs, notes, concepts, lines |
| `LinkBar.tsx`                              | The bar at what is selected                                                                                  |
| `steps.ts`, `text-lines.ts`, `colors.ts`   | Undo together with the knowledge, breaking text into lines, colors of pictures                               |

## Rules

- Documents store a drawing's id, never anything of the library. Storage is in `src/data/drawings.ts`.
- `content.scene` belongs to the engine. Nothing outside of its folder looks into it; `null` means empty. The server has a folder for
  Excalidraw as well, so that AIs know what is drawn: `server/drawings/excalidraw`.
- **What something drawn leads to is an address** (`/concepts/<id>`), in all three kinds, so whoever looks for addresses finds it. `nodesIn(content)` in `src/domain/drawn-nodes.ts` tells what is on any drawing,
  with words, note and concept. The note of an element of
  Excalidraw is its `customData.note`.
- **What was drawn on two computers at the same time is joined** (`joinDrawings` in the domain). Only where both have changed the same thing, such as the place of one shape, the later change counts.
  The other version is kept then, and the drawing says so, on the page as well as in its bar, until he has chosen. Excalidraw gives each shape new numbers by only opening a drawing (`version`, `index` …):
  they do not count as drawn.
- **A graph and a mindmap are drawn live wherever they are shown**, also an old version, because the picture that is stored as a file has no font of the app inside (`DrawingPicture`, `useFont`). A picture
  of Excalidraw brings its font. One that was made without a connection would have a wrong one, so it is not stored, and made later.
- One tab draws at a time (`reserveDrawing`). It gives the drawing back once everything is saved. Drawing begins at once, also without a connection, because
  this is only between the tabs of one browser: what the server has in addition arrives a moment later.
- **What arrives from elsewhere is never drawn over.** The canvas takes it over once it is ready, and not while a text is open (`onWriting`), because Excalidraw writes its
  words over everything when it is closed. Until then, what is saved says what it is based on.
- **Almost nothing may happen in every frame.** Excalidraw reports a change for each one while the canvas only moves. The user's screen shows 200 a second,
  which leaves 5 ms, and Excalidraw needs most of them. So what is selected is only looked up again when it has changed (`createDescriber`), only
  changed shapes are copied for saving (`copies.ts`), the view of a knowledge graph is stored when it rests (`viewports.ts`), and long work waits until the browser has time
  (`src/shared/lib/when-idle.ts`). `tests/perf/drawing.spec.ts` measures it.
- The canvas appears only with everything that belongs to it, and closes only when a pasted image has arrived (`onBusy`). In both cases,
  something that the user has just drawn or pasted was lost before.
- Every drawing has an SVG for a light background with its images inside, and with its fonts if Excalidraw made it, so it stays readable even without
  its engine. It is made when the canvas closes, and again whenever it does not fit to the content.
- **Nobody ever sees an old picture**, because it would be wrong after the drawing was changed elsewhere. When the server puts an earlier version back, it cannot make a picture, so
  it takes the old one away, and the first tab that shows the drawing makes a new one. Until then a tab says that it is being made, in the
  place of the last one.
- The canvas is not part of the document's block, because an editor may replace its blocks at any time.
- **The address says what is on the full screen** (`usePageDrawing` in `src/navigation`), so Back closes it. `openDrawing(id, pageOf)` opens one, and `pageOf` is the concept on whose page it is: what
  becomes a concept in the drawing gets its topics. The page of a concept can be open beside it. Escape closes that first.
- **Everything around the full screen gets no keys** while it is there, except those for every page (`InFrontContext`, `data-in-front`).
- **↗ and ● are ours in all three kinds** (`nodes/Signs.tsx`), and a part of an SVG, so they look the same on the canvas, on the page and in a stored picture. They are never a color or a border.
- On a page, the picture is the button, and the signs lie on it. A kind that depends on names and lines brings a `Picture` that is drawn anew; the others say with `signsOn` where the signs belong on the
  stored one.
- **One button leads to a concept, new or not** (`nodes/concept-picker.tsx`), for all kinds and for the words of a text. The note goes to the page only with a new one. There is no second button
  ([why](../../../docs/model.md#drawings)).
- **Making a concept is one step** with the line that an arrow becomes (`both` in `editing.ts`, `along` in `steps.ts`). Excalidraw has a history of its own, so `excalidraw/made-concepts.ts` looks what undo
  and redo have done to the pointer, and does the same with the page. A page on which somebody has written since always stays. Such a step is only taken back on the canvas (`say-undo.ts`): after the drawing was closed, Ctrl+Z on the page would only take the page away, and
  the node would point to nothing.
- **A note that is changed on the page is a step of the general history.** The text around it learns of it by `StepInTextContext`, because its editor gets the keys.
- **In Excalidraw, the concept is the `link` of the element where it is stored, and `customData.concept` while it is open** (`excalidraw/concept-links.ts`), because Excalidraw draws a sign of its own on
  everything with a link.

## Knowledge graphs

What is on one, and everything that changes it, is in `src/domain/graph`. It uses the canvas of `features/graph-canvas`.

| File in `graph/`                                                  | Responsibility                                                             |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `editing.ts`                                                      | The state, writing, and undo. Knows no React                               |
| `use-graph-commands.ts`                                           | Everything that can be done, for keys, menus, buttons and gestures         |
| `GraphEditor.tsx`                                                 | Keys, gestures, selection, copy and paste                                  |
| `nodes.ts`, `ThingView.tsx`, `FrameView.tsx`                      | What the canvas draws. Arrows are in `graph-canvas`                        |
| `sizes.ts`                                                        | How large a node is for its words. One that he has resized keeps that size |
| `GraphSvg.tsx`, `GraphPicture.tsx`                                | The picture, and how it lives on a page                                    |
| `menus.ts`, `GraphBar.tsx`, `GraphToolbar.tsx`, `FindOnGraph.tsx` | Menus and buttons                                                          |

- **A line between two concepts is solid and in no graph:** it is a `Relationship`, and `linesOn` finds it. An arrow with an end that is only text is dashed and stored. As soon as both ends are concepts, it
  becomes a line with its words and note (`turnIntoLines`). When a concept is taken off, its lines go on here as arrows.
- A concept is on a graph once. Pasting it again leaves it where it is.
- **With each letter, only what changes is drawn.** What all nodes and arrows read or get must stay the same object (`useSameActions`), or 300 of them are drawn again.
- A node never leaves out its handles, also while it is written: the canvas measures them once, and draws no arrow to a node without any.

## Mindmaps

A mindmap is a drawing with the format `mindmap` ([why](../../../docs/decisions/0023-mindmaps.md)). What is on it and how it is stored is in `src/domain/mindmap`.

| File in `mindmap/`                                                       | Responsibility                                                             |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `layout.ts`                                                              | Where every branch is, moving, sorting, and finding room. Knows no browser |
| `editing.ts`                                                             | Everything that can be done, and undo. Knows no React                      |
| `knowledge.ts`                                                           | What a branch leads to, and which lines are shown                          |
| `MindmapEditor.tsx`                                                      | The canvas (React Flow): keys, dragging, copying, choosing                 |
| `BranchView.tsx`, `nodes.ts`                                             | A branch on it. One that has not changed is not drawn again                |
| `BranchBar.tsx`, `map-menus.tsx`, `related-picker.tsx`, `MapToolbar.tsx` | Buttons and menus                                                          |
| `MapLines.tsx`, `MapPicture.tsx`, `LiveMapPicture.tsx`                   | The lines, the picture, and how it lives on a page                         |

- **Opening one never changes it.** Titles that are newer and branches that had to be rescued are shown, and stored with the next real change.
- **`tonesOn` says which color a branch has, and never its `tone` alone:** on maps from before January 2027, only main branches say theirs, and everything below has the same. Coloring or moving one first
  says what would change with it. `isBoxed` is only for a branch further down, because in the middle and on its own it has a box anyway.
- **Whatever makes a branch asks for the one before it** (`branchBefore` in `editing.ts`), and the new one looks like that (`lookLike`).
- **Every letter is reported** while words are written, and `onWriting` keeps changes from elsewhere away until they are finished.
- In a text, `DrawingView` draws it from what is stored and from the knowledge. The stored picture is only for backups, programs and the version before.

Tests: `layout.test.ts`, `editing.test.ts`, `src/domain/mindmap/mindmap.test.ts`, `tests/perf/mindmap.spec.ts`.

## Replacing Excalidraw

1. Add a folder that exports a `DrawingKind` with a format of its own, a line in `engines.ts`, and the owner of the library in
   `.dependency-cruiser.cjs`.
2. Offer only the new one in the menus, and keep the old one in the list: what was drawn with it still opens there. `EMPTY_DRAWING` has to stay as it is, because its format stands for Excalidraw everywhere.
3. Let the server read the new format, too (`server/drawings`).
4. To get rid of the old one, convert its scenes in a migration, or keep showing the SVGs only.

Excalidraw is loaded when a canvas opens or a picture has to be made (2 MB). `vite.config.ts` serves its fonts, which
otherwise come from the internet. The pen and libraries are hidden in `excalidraw.css`, because there is no setting
for them.

Tests: `src/data/drawings.test.ts` (storage), `DrawingView.test.tsx` (never an old picture).
