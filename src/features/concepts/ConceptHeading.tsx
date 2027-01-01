import type { ReactNode } from 'react';
import type { Concept } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { ConceptFields } from './ConceptFields';
import { conceptActions } from './concept-actions';
import { useNameProblem } from './name-taken';

/** The name and everything that is known about a concept, the same on its page and in the side panel. */
export function ConceptHeading({
  concept,
  isLarge,
  actions,
}: {
  concept: Concept;
  isLarge?: boolean;
  /** Beside the name. */
  actions?: ReactNode;
}) {
  const problemOf = useNameProblem(concept, 'mt-1');
  return (
    <header>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <InlineEdit
            label="Name"
            value={concept.title}
            wrap
            required
            problemOf={problemOf}
            onCommit={(title) => conceptActions.update([concept.id], { title }, 'Rename concept')}
            className={cn('max-h-none font-semibold', isLarge ? 'text-2xl' : 'text-xl')}
          />
        </div>
        {actions}
      </div>
      <ConceptFields concept={concept} />
    </header>
  );
}
