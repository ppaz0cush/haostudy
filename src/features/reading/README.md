# reading

The page on which a long text is read and written, with its outline beside it if the user wants that. Only the page of a concept uses it (`features/concepts`).

| Looking for                                  | File                                                           |
| -------------------------------------------- | -------------------------------------------------------------- |
| The page and what is beside what             | `ReadingPage.tsx`, `Divider.tsx`                               |
| View and Edit, "Only this section"           | `Modes.tsx`                                                    |
| The outline, and changes to the headings     | `Outline.tsx`, `section-actions.ts`                            |
| Reading and changing the text of the page    | `text-access.ts`                                               |
| What the browser remembers, and where he was | `reading-view.ts`, `use-kept-scroll.ts`, `use-read-section.ts` |

## Rules

- **The address says what is shown:** `#` and the id of a heading or another block. So Back, a reload, links and the search need nothing of their own.
- **The text is never unmounted,** also when only its outline seems to change. Its editor has the steps for Ctrl+Z.
- **What is changed from outside of the editor** goes through `changeText` in `src/data/transactions.ts`. That makes each change of a heading a step of the general undo, and leaves alone what was written since.
- What is changed in a list of blocks is a pure function of the domain (`src/domain/document/edit-sections.ts`), and has its tests there.
- While nothing is edited, no change is offered at all: neither in menus nor with a double click.

Spec: `openspec/specs/documents`. Tests: the functions in `src/domain/document`.
