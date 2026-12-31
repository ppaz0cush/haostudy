# table-views

Everything a table page needs apart from its columns. Knowledge, Questions, Boards and the topic pages use it.

- `TableWorkspace` combines saved views, filters, bulk actions, grouping, the table and the side panel.
- A view shows its rows as a table or as cards in columns (`layout.display`). The columns come from the grouping (`boardGrouping` when none is chosen), whose
  `groups` are all that there can be and whose `move` is what dragging does. `use-card-moves.ts` tells the user when a card is not where he dropped it. A column of the
  table is a value on the card: give it `isEmpty` when it can be left out, and `needsHeader` when it means nothing alone.
- `ViewTabs` shows as many views as fit into one line. `fit-tabs.ts` decides which, `use-fitting-tabs.ts` measures, and
  `ViewList` has all of them. The width beside the tabs must not change while the user filters, or they jump.
- `AdvancedFilter` is the button and the editor for conditions with "and" and "or". What they mean is in `domain/queries/conditions.ts`;
  each table brings its fields. Lists are chosen in a `NestedPopover`, because a second `openPopover` would replace the editor.
- `createTableViewStore` keeps the current filter and layout of one table across restarts. The same kind of
  rows in a second place gets its own store through `name`. It has the shape of a saved view, so the schema of
  `savedViews` checks it, and migrations upgrade it as well.
- The menu of a row and the bar for the selection act on the same `selected`, in the visible order. A row can be listed
  in several groups, so what belongs to one place in the table, such as the field for renaming, is found by `key`.
- The first view of a page has the fixed id `firstViewId`. As long as a page has no saved views, it is only shown (`useTableView`), and every change of the
  views saves it first (`ensureFirstView`). After that it is a view like any other.
- Which columns and groupings a table has, and how it looks at first, is in `TABLES` (`domain/tables.ts`), because the server checks with it what programs
  and AIs save as a view. A table draws a new column, and a test beside it says when the list does not have it.
- `useTableView` connects that state with saved views, which are workspace data and part of backups.

What is expected of a new column or filter: [docs/ux.md](../../../docs/ux.md#what-everything-new-has).
