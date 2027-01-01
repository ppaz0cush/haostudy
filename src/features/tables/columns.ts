import type { Id, TableField } from '@/domain';
import type { OpenTableView } from './open-view';

/** The name of a concept. It is always shown, because it is the only way to open one. */
export const TITLE: TableField['name'] = 'title';

/** Those that a table view shows, from left to right. */
export const shownColumns = ({ columns }: Pick<OpenTableView, 'columns'>): readonly string[] =>
  columns.includes(TITLE) ? columns : [TITLE, ...columns];

export const setColumns = (view: OpenTableView, label: string, columns: readonly string[]): void =>
  view.change(label, { columns });

export const showColumn = (view: OpenTableView, name: string): void =>
  setColumns(view, 'Show column', [...shownColumns(view.live.get()), name]);

export const hideColumn = (view: OpenTableView, name: string): void =>
  setColumns(
    view,
    'Hide column',
    shownColumns(view.live.get()).filter((other) => other !== name),
  );

/** A new field gets its column where it was made. A block on a page is no record, so nobody else can do that for it. */
export const shownInOf = ({ id }: OpenTableView): Id | undefined => id ?? undefined;
