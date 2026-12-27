import { selectSubpages, useEntities } from '@/data';
import type { Id } from '@/domain';
import type { TableGrouping } from '@/shared/ui/data-table';
import { subpagePath } from './subpage-path';

/** Groups rows by page, in the order of the sidebar. */
export function useSubpageGrouping<T extends { subpageIds: readonly Id[] }>(): TableGrouping<T> {
  const all = useEntities((state) => state.subpages);
  const subpages = useEntities(selectSubpages);
  const places = new Map(subpages.map(({ id }, index) => [id, index]));
  return {
    id: 'subpage',
    label: 'Page',
    getGroups: ({ subpageIds }) => {
      const known = subpageIds.flatMap((id) => all.get(id) ?? []);
      return known.length > 0
        ? known.map((subpage) => ({
            key: subpage.id,
            label: subpagePath(subpage, all),
            order: places.get(subpage.id) ?? 0,
          }))
        : [{ key: 'none', label: 'No page', order: Number.MAX_SAFE_INTEGER }];
    },
  };
}
