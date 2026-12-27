import { Link } from 'react-router';
import { selectSubpages, useEntities } from '@/data';
import type { Id } from '@/domain';
import { routes } from '@/navigation';
import { Tag } from '@/shared/ui/Tag';
import { subpagePath } from './subpage-path';

/** The pages that something is on, in the order of the sidebar. */
export function SubpageTags({ ids, linked }: { ids: readonly Id[]; linked?: boolean }) {
  const all = useEntities((state) => state.subpages);
  const subpages = useEntities(selectSubpages);
  return subpages
    .filter(({ id }) => ids.includes(id))
    .map((subpage) => {
      const path = subpagePath(subpage, all);
      const tag = <Tag tone="gray">{subpage.name}</Tag>;
      return linked ? (
        <Link
          key={subpage.id}
          to={routes.subpage(subpage)}
          title={`Open ${path}`}
          className="hover:brightness-110"
        >
          {tag}
        </Link>
      ) : (
        <span key={subpage.id} title={path} className="inline-flex min-w-0">
          {tag}
        </span>
      );
    });
}
