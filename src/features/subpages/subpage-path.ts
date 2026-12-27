import { onOneLine, type Id, type Subpage } from '@/domain';

/** Says where a page is, for example "Java / Concurrency". */
export function subpagePath(subpage: Subpage, all: ReadonlyMap<Id, Subpage>): string {
  const parent = subpage.parentId && all.get(subpage.parentId);
  return onOneLine(parent ? `${parent.name} / ${subpage.name}` : subpage.name);
}
