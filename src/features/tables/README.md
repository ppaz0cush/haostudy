# tables

Folders, table views and everything in them: what Tech and Life open with. It takes the place of `table-views`, `subpages`, `topics` and the tables of the three kinds of records
([design](../../../docs/redesign/design.md#features)).

- **Folders:** `FolderSection` is the tree in the sidebar, `FolderPage` the page of one, `StartPage` leads to the last one. Changes and the menu are in `folder-actions.tsx`. What this browser remembers (the last folder,
  its last table view, what is folded) is in `folder-memory.ts`.
- **Table views:** `ViewTabs` has those of a folder, `view-actions.tsx` what is done with a whole one. `OpenTableView` (`open-view.ts`) is one on the screen: its filter, columns and sorting, and `change`, which stores
  each change at once, as a step for undo. It knows nothing about where that is, so a block on a page can be one as well.
- **`TableViewPane`** shows one: actions, filters or what can be done with the selection, and below them the layout. It alone filters and sorts, with `filterTable` and `sortConcepts` of the domain.
- **`filters`** has the buttons and the advanced filter. What can be asked comes from `tableFields` of the domain, so a new field is there by itself: in “Advanced”, and behind “More” (`FieldFilters.tsx`), where it gets
  a button of its own once it is asked for.
- **Columns** are the facts of `features/fields` (`useFacts`) whose names are in the table view. A name without a fact belongs to a field that was deleted: it is left out, and never removed, because the field can
  come back.
- **The last row** (`table/NewRow.tsx`) and “+ New” make a concept with what the filter asks for (`givenByFilter`).

Two things are plugged in. The comments of their types say what an entry has to do:

- **An action on a table view** (`table-actions.ts`), such as practicing it: a button beside “+ New”. Features that know this one bring it, and `src/app/plugged-in.ts` has the list. `TableViewActions.tsx` shows them, and the
  entries of “+ New” from `features/concepts`.
- **A way to show a table view** (`layouts.ts`), as a table or as cards: a folder here and a line in `LAYOUTS`. `layoutOf` finds it. It gets the concepts in their order, and shows them with `DataTable` or `CardBoard`
  of `shared/ui/data-table`.

An empty table offers the example content of `src/mock-data/example` (`AddExampleContent.tsx`), as long as there is no concept at all.

There are no cards, and no table view is a block on a page: the user has decided to wait with both (2027-01-01). Both have their place here.
