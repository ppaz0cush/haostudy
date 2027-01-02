# tables

Folders, table views and everything in them: what Tech and Life open with ([what the user wants](../../../docs/model.md#folders-and-table-views)).

- **Folders:** `FolderSection` is the tree in the sidebar, `FolderPage` the page of one, `StartPage` leads to the last one. Changes and the menu are in `folder-actions.tsx`. What this browser remembers (the last folder,
  its last table view, what is folded) is in `folder-memory.ts`.
- **Table views:** `ViewTabs` has those of a folder, `view-actions.tsx` what is done with a whole one. `OpenTableView` (`open-view.ts`) is one on the screen: its filter, columns and sorting, and `change`, which stores
  each change at once, as a step for undo.
- **`TableViewPane`** shows one: actions, filters or what can be done with the selection, and the table below them. It alone filters and sorts, with `filterTable` and `sortConcepts` of the domain. When the filter or the
  sorting asks where concepts are used, it waits for the server instead of guessing (`asksAboutUses`).
- **`filters`** makes one list of `SimpleFilter`: one for every field (`field-filters.tsx`), also for those of the user and for hidden columns, and those for dates and “Advanced” (`ready-made-filters.tsx`). Every field with choices has the same popover, with “is”, “is not” and, when it can be empty, “is empty”. Where the filter keeps that is only known to `field-rules.ts`. `TableFilters` shows
  them as a row of buttons, where his own are behind “More” until they are used, or in the menu of one button when the table is narrow. What can be asked comes from `tableFields` of the domain, so a new field is there by
  itself, and in “Advanced” as well.
- **Columns** are the facts of `features/fields` (`useFacts`) whose names are in the table view. A name without a fact belongs to a field that was deleted: it is left out, and never removed, because the field can
  come back.
- **The last row** (`table/NewRow.tsx`) and “+ New” make a concept with what the filter asks for, and for the rest with the defaults of the table view (`givenInTable`). He chooses those in the menu of a column (`defaultEntry` in
  `features/fields`).

One thing is plugged in: **an action on a table view** (`table-actions.ts`), such as practicing it, is a button beside “+ New”. The comments of its type say what it has to do. Features that know this one bring it, and
`src/app/plugged-in.ts` has the list. `TableViewActions.tsx` shows them, and the entries of “+ New” from `features/concepts`.

An empty table offers the example content of `src/mock-data/example` (`AddExampleContent.tsx`), as long as there is no concept at all.

There are no cards, and no table view is a block on a page: the user has decided not to have them (2027-01-01).
