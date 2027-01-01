import type { ReactNode } from 'react';
import type { Concept } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { ConceptFields } from './ConceptFields';
import { conceptActions } from './concept-actions';
import { NameTaken, useConceptCalled } from './name-taken';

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
  const conceptCalled = useConceptCalled();
  return (
    <header>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <InlineEdit
            label="Name"
            value={concept.title}
            wrap
            required
            problemOf={(name) => {
              const other = conceptCalled(name, concept);
              return other && <NameTaken concept={other} className="mt-1" />;
            }}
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
