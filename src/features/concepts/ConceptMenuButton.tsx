import { Ellipsis } from 'lucide-react';
import type { Concept } from '@/domain';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { conceptMenu, type ConceptMenuOptions } from './concept-actions';

export const ConceptMenuButton = ({
  concept,
  ...options
}: { concept: Concept } & Omit<ConceptMenuOptions, 'anchor'>) => (
  <IconButton
    icon={Ellipsis}
    label="Concept actions"
    aria-haspopup="menu"
    onClick={({ currentTarget: anchor }) =>
      openMenu(anchor, conceptMenu(concept, { ...options, anchor }))
    }
  />
);
