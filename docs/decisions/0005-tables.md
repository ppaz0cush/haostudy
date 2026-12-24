# 0005 A small table model of our own

**Context.** Two tables with sorting by several columns, grouping with items in several groups, saved layouts, inline editing
and full keyboard control.

**Decision.** `shared/ui/data-table`: a pure model for sorting, grouping, column order and visibility (170 lines, unit-tested),
a component for keyboard, selection and menus, and TanStack Virtual for rendering only visible rows.

**Considered.** _TanStack Table_ covers the model, but not grouping where a question with two topics appears in both groups, and
its state would have to be translated into our saved views. _AG Grid_ and similar are applications of their own.

**Consequences.** New table features are ours to write. If tables ever need pivoting or editing of whole ranges, reconsider.
