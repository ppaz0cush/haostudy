import { linkedItem } from '../document/links';
import { wikiLink } from './links';

/**
 * What becomes of the link of a shape that is pasted into a drawing, which may come from another workspace: null when it leads
 * nowhere there. A note belongs to the diagram of an article; only a layer knows what to do with one.
 */
export function pastedLink(link: string, space: string): string | null {
  const target = wikiLink(link);
  if (target?.type === 'note') return null;
  if (space === 'wiki') return linkedItem(link) ? null : link;
  return target && link.startsWith('/articles/') ? `/wiki${link}` : link;
}
