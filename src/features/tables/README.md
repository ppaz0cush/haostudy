# tables

Folders, table views and everything in them: what Tech and Life open with. It takes the place of `table-views`, `subpages`, `topics` and the tables of the three kinds of records
([design](../../../docs/redesign/design.md#features)). `FolderSection` is its part of the sidebar.

Two things are plugged in. The comments of their types say what an entry has to do:

- **An action on a table view** (`table-actions.ts`), such as practicing it: a button beside “+ New”. Features that know this one bring it, and `src/app/plugged-in.ts` has the list. `TableViewHead.tsx` shows them, and the
  entries of “+ New” from `features/concepts`.
- **A way to show a table view** (`layouts.ts`), as a table or as cards: a folder here and a line in `LAYOUTS`. `layoutOf` finds it.

What a field holds is in `features/fields`. Until package A has built folders, there is one table view with every concept, which shows nothing.
