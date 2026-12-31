import { noteOfLink } from '@/domain';
import { toast } from '@/shared/ui/toast';
import type { PasteLinks } from './engine';

/** Shapes can come from a diagram, where a link may lead to a note that does not exist here. */
export const keepPastedLinks: PasteLinks = async (links) => {
  const next = new Map(links.map((link) => [link, noteOfLink(link) ? null : link]));
  if (links.some(noteOfLink)) {
    toast({
      title: 'Pasted without its notes',
      description: 'They stay where the shapes were copied, because they only exist there.',
    });
  }
  return next;
};
