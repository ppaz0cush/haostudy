import { FileText, Workflow } from 'lucide-react';
import { Link } from 'react-router';
import { selectAdjacency, useEntities, usesOf, useUses, type Use } from '@/data';
import { withoutAsked, type Concept, type Connection } from '@/domain';
import { PeekLink, routes } from '@/navigation';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { LoadProblem } from '@/shared/ui/feedback';
import { FoldingSection } from '@/shared/ui/FoldingSection';
import { nameOf } from './concept-name';

const NONE: readonly Connection[] = [];
type Place = Exclude<Use, { kind: 'line' }>;

/** The drawings and pages that lead to a concept. Nothing at all when there are none. Lines have a section of their own. */
export default function AppearsIn({ concept: { id } }: { concept: Concept }) {
  const { countOf, isComplete } = useUses();
  const concepts = useEntities((state) => state.concepts);
  const lines = useEntities(selectAdjacency).get(id) ?? NONE;
  const count = countOf(id) - lines.length;
  // Only the server knows where exactly. For most concepts, there is nothing to ask.
  const isNowhere = isComplete && count === 0;
  const { value, problem, reload } = useLoaded(`${id} ${count} ${isComplete}`, async () => ({
    id,
    places: isNowhere ? [] : ((await usesOf([id])).get(id) ?? []),
  }));
  const places = withoutAsked(value?.id === id ? value.places : [], lines)
    .filter((use): use is Place => use.kind !== 'line')
    // The names come from memory, so what was deleted a moment ago is not shown.
    .flatMap((place) => {
      const page = concepts.get(place.conceptId);
      return page ? [{ place, name: nameOf(page) }] : [];
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));
  if (places.length === 0 && !problem) return null;
  return (
    <FoldingSection id="appears-in" title="Appears in" count={places.length}>
      {problem && <LoadProblem reason={problem} onRetry={reload} />}
      <ul>
        {places.map(({ place, name }) => {
          const Icon = place.kind === 'drawing' ? Workflow : FileText;
          return (
            <li
              key={place.kind === 'drawing' ? place.drawingId : place.conceptId}
              className="-mx-1.5 flex min-h-7 items-center gap-2 rounded-md px-1.5 hover:bg-hover"
            >
              <Icon size={14} aria-hidden className="shrink-0 text-fg-faint" />
              {place.kind === 'drawing' ? (
                <Link
                  to={routes.concept(place.conceptId, undefined, { drawingId: place.drawingId })}
                  className="min-w-0 truncate hover:underline"
                >
                  {name}
                </Link>
              ) : (
                <PeekLink
                  item={{ type: 'concept', id: place.conceptId, blockId: place.blockId }}
                  className="min-w-0 truncate"
                >
                  {name}
                </PeekLink>
              )}
            </li>
          );
        })}
      </ul>
    </FoldingSection>
  );
}
