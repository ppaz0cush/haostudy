# graph-canvas

The canvas that knowledge graphs and exploring share: how it moves and zooms, and how arrows look. What a node looks like is said by whoever uses it.

- `GraphCanvas` wraps React Flow with our settings. Its handlers can be new ones in every render: it passes on the same ones, or all nodes would be drawn again.
- `ArrowView` draws an arrow, solid for a line between two concepts and dashed when it is only drawn. Several between the same two are spread (`src/shared/lib/spread-arrows.ts`).
  The sign of its note comes from outside (`ArrowSignContext`).
- `useCanvasState` gives the canvas its own copy of the nodes. Dragging changes only that copy; stored data
  is written when the drag ends. This is what keeps hundreds of nodes at 60 frames per second.
- The order of what covers what is written in `canvas.css`, because React Flow would put a selected frame in front of everything.
- `src/shared/lib/edge-geometry.ts` calculates where lines touch the shapes, for mindmaps as well. `layered-layout.ts` loads dagre on demand.
- "Fit to screen" is animated (`FIT_VIEW`), the first view of a canvas is not (`FIRST_VIEW`).
- `keepVisible` is for a page that opens beside the canvas and takes some of its room.
- Below 80 % zoom, words on arrows are only drawn for what is selected (`LABEL_ZOOM`).

`forceLayout` is in `domain/queries`, because the example content uses it as well.
