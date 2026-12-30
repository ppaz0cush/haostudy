import { pastedLink, wikiLink } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { toast } from '@/shared/ui/toast';
import type { PasteLinks } from './engine';

/** Shapes can come from another workspace, where a link may lead to something that does not exist here. */
export const keepPastedLinks: PasteLinks = async (links) => {
  const next = new Map(links.map((link) => [link, pastedLink(link, SPACE)]));
  const lost = links.filter((link) => next.get(link) === null);
  if (lost.length > 0) {
    toast({
      title: lost.some((link) => wikiLink(link)?.type === 'note')
        ? 'Pasted without its notes'
        : 'Pasted without its links',
      description: 'They stay where the shapes were copied, because they only exist there.',
    });
  }
  return next;
};
