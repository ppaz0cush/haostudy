# graph-canvas

The canvas that boards and exploration share: how concepts and connections look and how zooming feels.

- `GraphCanvas` wraps React Flow with our interaction settings; `ConceptNodeView` and `RelationshipEdgeView`
  draw. What a node can trigger is passed down through `CanvasActionsContext`.
- `FrameView` is an area behind concepts. Only its title and border take the pointer, so everything else works in it as on the empty canvas. The
  order of what covers what is written in `canvas.css`, because React Flow would put a selected frame in front of everything.
- `useCanvasState` gives the canvas its own copy of the nodes. Dragging changes only that copy; stored data
  is written when the drag ends. This is what keeps 100 nodes at 60 frames per second.
- `buildEdges` turns relationships into lines and spreads several connections between the same two concepts.
- `src/shared/lib/edge-geometry.ts` calculates where lines touch the shapes, for mindmaps as well. `layered-layout.ts` loads dagre on demand.
- "Fit to screen" is animated (`FIT_VIEW`), the first view of a canvas is not (`FIRST_VIEW`).
- Below 80 % zoom, labels are only drawn for the selected concept (`LABEL_ZOOM`).

`forceLayout` is in `domain/queries`, because the demo content uses it as well.
