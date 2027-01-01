import { useState } from 'react';
import { selectRelationshipTypes, transact, useEntities } from '@/data';
import {
  createConcept,
  createRelationship,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  isCalled,
  onOneLine,
  updateRelationship,
  type Id,
  type Tx,
} from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import { Input } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

/** The kind used last; the next line usually is of the same one. */
const useLastLine = createPersistedStore('last-line-on-page', {
  typeId: z.string().catch(FALLBACK_RELATIONSHIP_TYPE_ID),
  isOutgoing: z.boolean().catch(true),
});

export const openLinePicker = (anchor: PopupAnchor, conceptId: Id): void =>
  openPopover(anchor, (close) => <LinePicker conceptId={conceptId} onDone={close} />);

/** How, and then to which concept. That one can be made on the way. */
function LinePicker({ conceptId, onDone }: { conceptId: Id; onDone: () => void }) {
  const kinds = useEntities(selectRelationshipTypes);
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const { typeId, isOutgoing } = useLastLine();
  const [words, setWords] = useState('');

  const isItself = (name: string) => {
    const concept = concepts.get(conceptId);
    return concept !== undefined && isCalled(concept, name);
  };

  const draw = (getOther: (tx: Tx) => Id) => {
    const existing = useEntities.getState().relationships;
    const label = words.trim();
    const line = transact({ label: 'Draw line' }, (tx) => {
      const other = getOther(tx);
      const drawn = createRelationship(tx, {
        sourceId: isOutgoing ? conceptId : other,
        targetId: isOutgoing ? other : conceptId,
        typeId,
        label,
      });
      // There is one of this kind already, and it has no words yet.
      if (drawn && label && !drawn.label) updateRelationship(tx, drawn.id, { label });
      return drawn;
    });
    if (!line || !existing.has(line.id) || (label && !line.label)) return;
    toast({
      title: 'They have a line of this kind already',
      description: line.label ? `It says “${line.label}”. Its menu changes that.` : undefined,
    });
  };

  return (
    <div>
      <div className="flex w-64 flex-col gap-1.5 p-2 pb-1">
        <select
          aria-label="Kind of line"
          value={`${typeId} ${isOutgoing ? 'out' : 'in'}`}
          onChange={({ target }) => {
            const [next = FALLBACK_RELATIONSHIP_TYPE_ID, side] = target.value.split(' ');
            useLastLine.setState({ typeId: next, isOutgoing: side === 'out' });
          }}
          className="h-7 rounded-md border border-line-strong bg-raised px-1.5"
        >
          {kinds.map(({ id, name, inverseName, directed }) => (
            <optgroup key={id} label={name}>
              <option value={`${id} out`}>{name} …</option>
              {directed && <option value={`${id} in`}>{inverseName} …</option>}
            </optgroup>
          ))}
        </select>
        <Input
          aria-label="Words of your own"
          placeholder="Or in your own words"
          value={words}
          onChange={({ target }) => setWords(target.value)}
        />
      </div>
      <OptionPicker
        label="Concept at the other end"
        placeholder="Which concept?"
        multiple={false}
        options={[...concepts.values()]
          .filter(({ id }) => id !== conceptId)
          .map(({ id, title, otherNames, topicIds }) => {
            const own = topicIds.flatMap((topicId) => topics.get(topicId) ?? []);
            return {
              value: id,
              label: onOneLine(title) || 'Untitled',
              otherNames,
              ...(own[0] && { tone: own[0].color }),
              hint: own.map(({ name }) => name).join(', '),
            };
          })}
        value={[]}
        onChange={([id]) => id && draw(() => id)}
        onCreate={(title) =>
          draw((tx) => {
            const topicIds = tx.get('concepts', conceptId)?.topicIds ?? [];
            return createConcept(tx, { title, topicIds }).id;
          })
        }
        canCreate={(title) => !isItself(title)}
        onDone={onDone}
      />
    </div>
  );
}
