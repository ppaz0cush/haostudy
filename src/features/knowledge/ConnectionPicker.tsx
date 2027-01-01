import { useState } from 'react';
import { createNewConcept, selectRelationshipTypes, transact, useEntities } from '@/data';
import { createRelationship, FALLBACK_RELATIONSHIP_TYPE_ID, type Id, type Tx } from '@/domain';
import { LINE_WORDS } from '@/shared/config/space';
import { openPopover } from '@/shared/ui/overlays';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { ConceptQuickAdd } from './ConceptQuickAdd';
import { useLastConnection } from './last-connection';

interface ConnectionPickerProps {
  conceptId: Id;
  scope?: string;
  /** What else belongs to connecting it. Undo takes back both at once. */
  alongWith?: (tx: Tx, otherId: Id) => void;
  /** Called after the connection was created. */
  onConnected: () => void;
}

/** Choose how, then with what. The other concept can be created on the way. */
function ConnectionPicker({ conceptId, scope, alongWith, onConnected }: ConnectionPickerProps) {
  const types = useEntities(selectRelationshipTypes);
  const topicIds = useEntities((state) => state.concepts.get(conceptId)?.topicIds) ?? [];
  const last = useLastConnection();
  const [excluded] = useState(() => new Set([conceptId]));

  const connect = (getOther: (tx: Tx) => Id) => {
    transact({ label: `Add ${LINE_WORDS.one}`, scope }, (tx) => {
      const other = getOther(tx);
      createRelationship(tx, {
        sourceId: last.outgoing ? conceptId : other,
        targetId: last.outgoing ? other : conceptId,
        typeId: last.typeId,
      });
      alongWith?.(tx, other);
    });
    onConnected();
  };

  return (
    <div className="flex flex-col">
      <select
        aria-label={`Kind of ${LINE_WORDS.one}`}
        value={`${last.typeId} ${last.outgoing ? 'out' : 'in'}`}
        onChange={(event) => {
          const [typeId = FALLBACK_RELATIONSHIP_TYPE_ID, side] = event.target.value.split(' ');
          useLastConnection.setState({ typeId, outgoing: side === 'out' });
        }}
        className="m-2 mb-1 h-7 rounded-md border border-line bg-raised px-1.5 text-fg-muted"
      >
        {types.map((type) => (
          <optgroup key={type.id} label={type.name}>
            <option value={`${type.id} out`}>{type.name} …</option>
            {type.directed && <option value={`${type.id} in`}>{type.inverseName} …</option>}
          </optgroup>
        ))}
      </select>
      <ConceptQuickAdd
        exclude={excluded}
        placeholder="Which concept?"
        onPick={(concept) => connect(() => concept.id)}
        onCreate={(title) => connect((tx) => createNewConcept(tx, { title, topicIds }).id)}
        className="rounded-none shadow-none"
      />
    </div>
  );
}

export function openConnectionPicker(
  anchor: PopupAnchor,
  options: Omit<ConnectionPickerProps, 'onConnected'> & { onConnected?: () => void },
): void {
  openPopover(anchor, (close) => (
    <ConnectionPicker
      {...options}
      onConnected={() => {
        close();
        options.onConnected?.();
      }}
    />
  ));
}
