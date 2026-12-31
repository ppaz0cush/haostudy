# reading

The page on which a long text is read and written: its outline, the text and a diagram, of which at most two are beside each other. Concepts, wikis and templates
use it in every workspace. And diagrams, wherever one is opened.

| Looking for                                  | File                                                           |
| -------------------------------------------- | -------------------------------------------------------------- |
| The page and what is beside what             | `ReadingPage.tsx`, `Divider.tsx`                               |
| View and Edit, "Only this section"           | `Modes.tsx`                                                    |
| The outline, and changes to the headings     | `Outline.tsx`, `section-actions.ts`                            |
| An open diagram: its bar, layers and canvas  | `DiagramPane.tsx`, `LayerTabs.tsx`, `diagram-actions.tsx`      |
| The note of a box                            | `BoxNotePanel.tsx`                                             |
| What a box leads to, and choosing it         | `box-links.tsx`                                                |
| Notes that go along when a box is copied     | `copied-notes.ts`                                              |
| A diagram on top of a page of another kind   | `DiagramHost.tsx`, mounted once in the app shell               |
| Reading and changing the text of the page    | `text-access.ts`                                               |
| What the browser remembers, and where he was | `reading-view.ts`, `use-kept-scroll.ts`, `use-read-section.ts` |

## Rules

- **The address says what is shown:** `#` and the id of a heading, diagram, layer or note, and `?box=` for a box. So Back, a reload, links and the search need nothing of their own. The page only keeps
  what it showed last, such as the layer of each diagram and whether one is pinned.
- **The text is never unmounted,** also when it is hidden behind the outline or a diagram. Its editor has the steps for Ctrl+Z.
- **What is changed from outside of the editor** goes through `changeText` in `src/data/transactions.ts`: headings in the outline, layers and names. That makes each a step of the general undo, and leaves alone what was
  written since. The text of a note has an editor of its own, so its changes are no steps there.
- What is changed in a list of blocks is a pure function of the domain (`src/domain/document/edit-sections.ts`, `diagrams.ts`), and has its tests there.
- A diagram is a part of its text and has no record ([decision 0022](../../../docs/decisions/0022-wiki-and-diagrams.md)). Only its drawings are records, and `features/drawings` shows them.
- While nothing is edited, no change is offered at all: neither in menus nor with a double click.
- Outside of this page, such as in the side panel, an answer or an earlier version, `DiagramHost` opens a diagram on top of everything. Which text it belongs to comes from the editor or reader that shows it (`features/documents/open-diagram.ts`). A version from before can only be looked at.
- Questions do not use the page: their answer is hidden, and an outline would tell what is in it.

Spec: `openspec/specs/documents`, `openspec/specs/diagrams`. Tests: `tests/e2e/diagrams.spec.ts`, `tests/e2e/wiki.spec.ts`, and the functions in `src/domain/document`.
