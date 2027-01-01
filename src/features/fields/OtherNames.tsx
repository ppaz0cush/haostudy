import { X } from 'lucide-react';
import { useState } from 'react';
import { undo, useConcept, useEntities } from '@/data';
import { isCalled, onOneLine, type Concept, type Id } from '@/domain';
import { useUncommittedInput } from '@/shared/hooks/use-uncommitted-input';
import { keyOf, SHORTCUTS } from '@/shared/shortcuts';
import { Input } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { changeConcepts } from './concept-changes';
import { NameTaken, useConceptCalled } from './name-taken';

/** What a concept is called as well: Enter adds a name, Backspace in the empty field takes the last one away. */
export const openOtherNames = (anchor: PopupAnchor, conceptId: Id): void =>
  openPopover(anchor, () => <OtherNames conceptId={conceptId} />);

function OtherNames({ conceptId }: { conceptId: Id }) {
  const concept = useConcept(conceptId);
  const [typed, setTyped] = useState('');
  const [steps, setSteps] = useState(0);
  const taken = useConceptCalled()(typed, concept);
  const name = onOneLine(typed);
  const change = (label: string, next: (names: Concept['otherNames']) => string[]) => {
    const { otherNames = [] } = useEntities.getState().concepts.get(conceptId) ?? {};
    changeConcepts([conceptId], label, { otherNames: next(otherNames) });
    setSteps(steps + 1);
  };
  const add = () => {
    if (!concept || !name || taken) return;
    if (!isCalled(concept, name)) change('Add another name', (names) => [...names, name]);
    setTyped('');
  };
  const takeAway = (away: string) =>
    change('Take away another name', (names) => names.filter((other) => other !== away));
  const input = useUncommittedInput(add);
  if (!concept) return null;
  const { otherNames } = concept;
  return (
    <div className="w-72 p-2">
      {otherNames.length > 0 && (
        <ul aria-label="Other names" className="mb-2 flex max-h-60 flex-wrap gap-1 overflow-y-auto">
          {otherNames.map((other) => (
            <li
              key={other}
              className="flex max-w-full items-center rounded-sm bg-active pl-1.5 text-fg"
            >
              <span title={other} className="truncate">
                {other}
              </span>
              <button
                type="button"
                aria-label={`Take away “${other}”`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => takeAway(other)}
                className="flex size-5 shrink-0 items-center justify-center text-fg-faint hover:text-fg"
              >
                <X size={12} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        aria-label="Another name"
        aria-invalid={taken ? true : undefined}
        placeholder="Another name, then Enter"
        autoFocus
        value={typed}
        onChange={({ target }) => {
          setTyped(target.value);
          input.note();
        }}
        onBlur={input.commit}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const last = otherNames.at(-1);
          if (event.key === 'Enter') {
            event.preventDefault();
            input.commit();
          } else if (event.key === 'Escape') {
            // The list closes, and what he has not added is given up.
            input.clear();
            setTyped('');
          } else if (typed === '' && event.key === 'Backspace' && last !== undefined) {
            event.preventDefault();
            // Who holds the key wants to empty the field.
            if (!event.repeat) takeAway(last);
          } else if (
            typed === '' &&
            steps > 0 &&
            keyOf(event.nativeEvent) === SHORTCUTS.undo.keys
          ) {
            // The field would bring back letters that are in the list already.
            event.preventDefault();
            undo();
            setSteps(steps - 1);
          }
        }}
      />
      {taken && <NameTaken concept={taken} name={name} className="mt-1.5 px-1" />}
      {!taken && name !== '' && isCalled(concept, name) && (
        <p role="status" className="mt-1.5 px-1 text-xs text-fg-muted">
          It is called like that already.
        </p>
      )}
    </div>
  );
}
