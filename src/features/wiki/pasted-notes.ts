import { useWiki } from '@/data';
import { wikiLink, type Id } from '@/domain';
import { copyNotes } from '@/features/documents';
import { keepPastedLinks, type PasteLinks } from '@/features/drawings';

/** Within an article, boxes share their note. In another one, they get a copy of it. */
export async function pasteIntoDiagram(
  links: Parameters<PasteLinks>[0],
  diagramId: Id,
): ReturnType<PasteLinks> {
  const { boxNotes, diagrams } = useWiki.getState();
  const ownerOf = (id: Id | undefined) => diagrams.get(id ?? '')?.ownerId;
  const result = new Map<string, string | null>();
  const foreign = new Map<string, Id>();
  for (const link of links) {
    const target = wikiLink(link);
    const note = target?.type === 'note' ? boxNotes.get(target.id) : undefined;
    if (!note) continue;
    if (ownerOf(note.diagramId) === ownerOf(diagramId)) result.set(link, link);
    else foreign.set(link, note.id);
  }
  const copies = await copyNotes([...foreign.values()], diagramId);
  for (const [link, id] of foreign) result.set(link, `/notes/${copies.get(id) ?? id}`);
  const others = await keepPastedLinks(links.filter((link) => !result.has(link)));
  return new Map([...result, ...others]);
}
