import { selectSubpages, useEntities } from '@/data';
import { putOnSubpages, type Id, type Subpage, type SubpageScope } from '@/domain';
import { NO_GROUP, type GroupKey, type TableGrouping } from '@/shared/ui/data-table';
import { subpagePath } from './subpage-path';

const NO_PAGE: GroupKey = { key: NO_GROUP, label: 'No page', order: Number.MAX_SAFE_INTEGER };

/** Groups rows by page, in the order of the sidebar. */
export function useSubpageGrouping<T extends { subpageIds: readonly Id[] }>(
  scope: SubpageScope,
): TableGrouping<T> {
  const all = useEntities((state) => state.subpages);
  const subpages = useEntities(selectSubpages);
  const places = new Map(subpages.map(({ id }, index) => [id, index]));
  const groupOf = (subpage: Subpage): GroupKey => ({
    key: subpage.id,
    label: subpagePath(subpage, all),
    order: places.get(subpage.id) ?? 0,
  });
  return {
    id: 'subpage',
    label: 'Page',
    getGroups: ({ subpageIds }) => {
      const known = subpageIds.flatMap((id) => all.get(id) ?? []);
      return known.length > 0 ? known.map(groupOf) : [NO_PAGE];
    },
    groups: [...subpages.filter((subpage) => subpage.scope === scope).map(groupOf), NO_PAGE],
    isLink: true,
    move: (tx, ids, from, to) =>
      putOnSubpages(tx, scope, ids, { remove: [from], add: to === NO_GROUP ? [] : [to] }),
  };
}
