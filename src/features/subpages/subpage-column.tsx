import { useEntities } from '@/data';
import type { Id, SubpageScope } from '@/domain';
import type { DataTableColumn } from '@/shared/ui/data-table';
import { subpageActions } from './subpage-actions';
import { SubpageTags } from './SubpageTags';

/**
 * The column that says on which pages a row is. There is none as long as there are no pages, because it takes the space of
 * others. `undoScope` as in `subpageActions`.
 */
export function useSubpageColumn<T extends { id: Id; subpageIds: readonly Id[] }>(
  scope: SubpageScope,
  undoScope?: string,
): DataTableColumn<T>[] {
  const subpages = useEntities((state) => state.subpages);
  if (![...subpages.values()].some((subpage) => subpage.scope === scope)) return [];
  const names = ({ subpageIds }: T) =>
    subpageIds.map((id) => subpages.get(id)?.name ?? '').join(', ');
  return [
    {
      id: 'subpages',
      header: 'Pages',
      width: 116,
      compare: (a, b) => names(a).localeCompare(names(b)),
      isEmpty: (row) => names(row) === '',
      render: ({ subpageIds }) => <SubpageTags ids={subpageIds} />,
      edit: ({ id }, anchor) => subpageActions.choose(scope, anchor, [id], undoScope),
    },
  ];
}

/** What an empty page says about itself. */
export const EMPTY_SUBPAGE = {
  title: 'Nothing is on this page yet',
  describe: (noun: string, main: string): string =>
    `Create a ${noun} here. In ${main}, press A to put one on a page, or select several.`,
};
