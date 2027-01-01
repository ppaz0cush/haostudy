import type { ReactNode } from 'react';
import { useEntities } from '@/data';
import { conceptCalled, type Concept } from '@/domain';
import { openConcept } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { nameOf } from './concept-name';

interface NameTakenProps {
  /** The one that is called like that already. */
  concept: Concept;
  /** More that can be done with it right here. */
  children?: ReactNode;
  className?: string;
}

/** One sentence at the field in which the name was typed. */
export const NameTaken = ({ concept, children, className }: NameTakenProps) => (
  <p role="status" className={cn('text-xs font-normal text-fg-muted', className)}>
    “{nameOf(concept)}” exists already. {children}
    <NameButton onClick={() => openConcept(concept.id)}>Open it</NameButton>
  </p>
);

export const NameButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    // The field keeps the keyboard, and what was typed.
    onMouseDown={(event) => event.preventDefault()}
    onClick={onClick}
    className="text-accent hover:underline"
  >
    {children}
  </button>
);

/** The concept that stands in the way of a name that is typed for `own`, or for a new one. */
export function useConceptCalled(): (name: string, own?: Concept) => Concept | undefined {
  const concepts = useEntities((state) => state.concepts);
  return (name, own) => conceptCalled(concepts.values(), name, own);
}

/** For the `problemOf` of a field in which this concept is renamed. */
export function useNameProblem(own: Concept, className?: string): (name: string) => ReactNode {
  const called = useConceptCalled();
  return (name) => {
    const other = called(name, own);
    return other && <NameTaken concept={other} className={className} />;
  };
}
