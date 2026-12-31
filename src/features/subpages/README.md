# subpages

Pages that the user puts into Knowledge, Questions and Boards, and into the list of the Wiki, such as Java, and into these, such as Concurrency. The app calls them pages; the code
calls them subpages, because everything else in the app has pages as well.

- What is on a page was put there by hand, and may be on several. A page does not show what is only on one in it, and the main page shows everything.
  Each of the three has pages of its own (`Subpage.scope`). The rules are in `domain/operations/subpages.ts`.
- `SubpageFrame` is around the table of each main page. It finds the page in the address, shows its name, and says when it no longer exists.
- A table gets the column, the group, the buttons for several rows and the entries of the menu from here (`subpage-column.tsx`, `subpage-grouping.ts`,
  `SubpageButtons.tsx`, `subpage-menu.ts`), and `SubpageProperty` is the row in the side panel. `ConceptTable`, `QuestionTable` and
  `BoardsPage` show how they fit together.
- Each page remembers its own filters and has its own saved views: `storeForEach` in `features/table-views`.
- `subpageMenu` is the context menu of a page, used by the sidebar and by the page itself. Changes go through `subpageActions`.
- The tree in the sidebar is `app/shell/SubpageLinks.tsx`.

Spec: `openspec/specs/pages`. Tests: `tests/e2e/subpages.spec.ts`, `src/data/subpages.test.ts`.
