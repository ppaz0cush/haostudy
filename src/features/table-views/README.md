# table-views

Everything a table page needs apart from its columns. Knowledge, Questions and the topic pages use it.

- `TableWorkspace` combines saved views, filters, bulk actions, grouping, the table and the side panel.
- `createTableViewStore` keeps the current filter and layout of one table across restarts. The same kind of
  rows in a second place gets its own store through `name`. It has the shape of a saved view, so migrations of
  `savedViews` upgrade it as well.
- `useTableView` connects that state with saved views, which are workspace data and part of backups.

A new filter property: add it to the filter type and function in `domain/queries`, to its empty value, and to
the feature's `*Filters.tsx`. Saved views from before fall back to the empty value.
