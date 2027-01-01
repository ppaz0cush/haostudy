import { Link } from 'react-router';
import type { ActivityThing } from '@/contract';
import { useEntities, type EntityState } from '@/data';
import { PeekLink, peekTargetOf, routes } from '@/navigation';
import { titleOf } from './fields';

type Named = NonNullable<ActivityThing['of']>;

/** The page of something, if it has one. */
function pageOf({ type, id, exists }: Named, { tableViews }: EntityState): string | undefined {
  if (!exists) return undefined;
  switch (type) {
    case 'concept':
      return routes.concept(id);
    case 'folder':
      return routes.folder(id);
    case 'table view': {
      const view = tableViews.get(id);
      return view && routes.folder(view.folderId, id);
    }
    case 'topic':
      return routes.settings('topics');
    case 'field':
    case 'choice':
      return routes.settings('fields');
    case 'connection kind':
      return routes.settings('relationships');
    case 'setting':
      return routes.settings('appearance');
    default:
      return undefined;
  }
}

/** The name of something, and the way to it as long as it is there. What has no page is found at what it belongs to. */
export function ThingLink({ thing, className }: { thing: ActivityThing; className?: string }) {
  const entities = useEntities();
  const title = titleOf(thing);
  const page =
    pageOf(thing, entities) ?? (thing.exists && thing.of ? pageOf(thing.of, entities) : undefined);
  if (!page) return <span className={className}>{title}</span>;
  const target = peekTargetOf(page);
  return target ? (
    // Beside the list, so that he can look at one after the other.
    <PeekLink item={target} className={className}>
      {title}
    </PeekLink>
  ) : (
    <Link to={page} className={`hover:underline ${className ?? ''}`}>
      {title}
    </Link>
  );
}
