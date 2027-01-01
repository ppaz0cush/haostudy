import { Plus } from 'lucide-react';
import { Fragment } from 'react';
import { useUses } from '@/data';
import type { Concept } from '@/domain';
import { useFacts, type ConceptFact } from '@/features/fields';
import { plural } from '@/shared/lib/format';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { ValueButton } from '@/shared/ui/Property';

/** These say by themselves what they are. */
const WITHOUT_NAME = new Set(['type', 'topics', 'status', 'priority', 'usedIn']);
/** When a concept was made and changed stands in tables. */
const NOT_HERE = new Set(['created', 'updated']);

/** Nearly every concept gets some, so choosing them is always one click. */
const isAlways = ({ name }: ConceptFact): boolean => name === 'topics' || name === 'type';

/** Everything about a concept that has a value, in one quiet row. What is empty can be added. */
export function ConceptFields({ concept }: { concept: Concept }) {
  const { id } = concept;
  const facts = useFacts().filter(({ name }) => !NOT_HERE.has(name));
  // What the app fills in comes by itself.
  const empty = facts.filter(
    (fact) => fact.edit && !fact.isCorrection && fact.isEmpty(concept) && !isAlways(fact),
  );
  return (
    <div
      role="group"
      aria-label="Fields"
      className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-fg-muted"
    >
      {facts
        .filter((fact) => isAlways(fact) || !fact.isEmpty(concept))
        .map((fact) => (
          <Fragment key={fact.name}>
            {fact.name === 'usedIn' ? (
              <UsedIn id={id} />
            ) : (
              <FactInRow fact={fact} concept={concept} />
            )}
          </Fragment>
        ))}
      {empty.length > 0 && (
        <IconButton
          icon={Plus}
          size="sm"
          label="Add a field"
          aria-haspopup="menu"
          className="text-fg-faint"
          onClick={({ currentTarget: button }) =>
            openMenu(
              button,
              empty.map(({ label, icon, edit }) => ({
                label,
                icon,
                onSelect: () => edit?.(button, [id]),
              })),
            )
          }
        />
      )}
    </div>
  );
}

function FactInRow({ fact, concept }: { fact: ConceptFact; concept: Concept }) {
  const { name, label, render, edit } = fact;
  const value = (
    <>
      {!WITHOUT_NAME.has(name) && <span className="text-fg-faint">{label}</span>}
      {name === 'topics' && fact.isEmpty(concept) ? (
        <span className="text-fg-faint">Add topics</span>
      ) : (
        render(concept)
      )}
    </>
  );
  return edit ? (
    <ValueButton label={label} onOpen={(anchor) => edit(anchor, [concept.id])}>
      {value}
    </ValueButton>
  ) : (
    <span title={label} className="flex min-h-6.5 items-center gap-1">
      {value}
    </span>
  );
}

/** Where exactly is below the text. */
function UsedIn({ id }: { id: string }) {
  const count = useUses().countOf(id);
  return (
    count > 0 && (
      <span title="Drawings, pages and lines" className="text-fg-faint">
        {`Used in ${plural(count, 'place')}`}
      </span>
    )
  );
}
