# table-views

Everything a table page needs apart from its columns. Knowledge, Questions and the topic pages use it.

- `TableWorkspace` combines saved views, filters, bulk actions, grouping, the table and the side panel.
- `ViewTabs` shows as many views as fit into one line. `fit-tabs.ts` decides which, `use-fitting-tabs.ts` measures, and
  `ViewList` has all of them. The width beside the tabs must not change while the user filters, or they jump.
- `createTableViewStore` keeps the current filter and layout of one table across restarts. The same kind of
  rows in a second place gets its own store through `name`. It has the shape of a saved view, so the schema of
  `savedViews` checks it, and migrations upgrade it as well.
- The menu of a row and the bar for the selection act on the same `selected`, in the visible order. A row can be listed
  in several groups, so what belongs to one place in the table, such as the field for renaming, is found by `key`.
- `useTableView` connects that state with saved views, which are workspace data and part of backups.

A new filter property: add it to the filter type and function in `domain/queries`, to its empty value, to the schema,
to `savedViews` with a migration, and to the feature's `*Filters.tsx`.
