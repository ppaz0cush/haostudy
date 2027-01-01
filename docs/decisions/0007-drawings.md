# 0007 Excalidraw behind our own drawing record

**Context.** Explanations need boxes, arrows and text that are drawn with the mouse, right inside of a document. The user wants
to be able to replace the library later without losing drawings.

**Decision.** Use Excalidraw 0.18.1. A document only stores a drawing's id (`drw_…`). The drawing is a record of our own that
wraps Excalidraw's open JSON unchanged, together with the name of its format, our ids of its images, its text, and an SVG for
reading. One folder knows the library, behind the contract in `features/drawings/engine.ts`. The canvas covers the
whole app, because two editors within each other fight for keys, scrolling and undo.

**Extended on 2026-12-29, and given up with boards in January 2027** ([0025](0025-everything-is-a-concept.md))**.** A board can be a drawing, too, because the user wants to draw freely and open what a shape is about. It uses the same record and engine, as a part
of the page and not above it. A shape leads to a concept or question by the link that every element of Excalidraw has, with the address that links in texts have. That keeps
the file an ordinary one of Excalidraw. Not chosen: concepts as shapes of our own (Excalidraw has none), connections made from arrows (a sketch is no knowledge), links
between boards, and links in drawings of texts (a panel within a panel). Two canvases at once, one of them in a text in the panel, were tried first and do not disturb each other.

**Considered**

- _A shape format of our own:_ independent, but opening and saving would each be a conversion that loses something.
- _tldraw:_ needs a license for production use.
- _Mermaid:_ stores text only, but diagrams are typed instead of drawn. Since 2027-01-01 it is there next to this, as a block whose code an AI writes, and which opens at mermaid.live.
- _Embedding boards:_ those are about concepts, and a text needs arbitrary boxes.
- _The scene inside of the document:_ simpler, but every keystroke would save it, and it could not be merged.

**Consequences.** Old drawings stay visible without Excalidraw and open as long as its engine is kept. Copies of a drawing are
independent. Two versions made at the same time cannot be combined; both are kept and the user chooses. The build grows by the
library and its fonts (loaded only when needed). `package.json` overrides three packages below Excalidraw that have
known vulnerabilities; check with `npm audit` whether that is still necessary when updating it. The group in
`vite.config.ts` names files of this version and has to be checked as well: the end-to-end tests fail if it does not fit.
