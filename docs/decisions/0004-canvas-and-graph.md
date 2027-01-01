# 0004 React Flow and our own layout

_Since January 2027 there are no boards: a graph is a drawing on a page ([0025](0025-everything-is-a-concept.md)). Canvas and layout are still these._

**Context.** Boards with up to 100 nodes must feel like Excalidraw. Exploration has to add nodes without moving the ones that
are visible.

**Decision.** React Flow renders and handles gestures, with our own nodes, lines and settings. Lines attach where they are
shortest instead of at fixed handles. While dragging, only the canvas's own copy of the nodes changes. The layout for
exploration and "arrange by closeness" is a small deterministic force simulation in the domain; "arrange in layers" uses dagre.

**Considered**

- _Excalidraw or tldraw:_ drawing tools. Nodes that are records in a database would fight against their model.
- _Sigma or Cytoscape:_ made for thousands of nodes that are looked at, not for editing cards.
- _d3-force or ELK:_ neither keeps chosen nodes fixed and boxes apart the way expanding requires; the first is not deterministic
  without care, the second is 1.4 MB.

**Consequences.** Everything about the canvas is in `features/graph-canvas`. A view of the entire graph would need a
WebGL renderer next to it.
