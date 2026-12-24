import { useState } from 'react';
import { selectRelationshipTypes, transact, useEntities } from '@/data';
import {
  createConcept,
  createRelationship,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type Id,
  type Tx,
} from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';
import { openPopover } from '@/shared/ui/overlays';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { ConceptQuickAdd } from './ConceptQuickAdd';

/** The kind of connection used last; the next one usually is of the same kind. */
export const useLastConnection = createPersistedStore('last-connection', {
  typeId: FALLBACK_RELATIONSHIP_TYPE_ID,
  outgoing: true,
});

interface ConnectionPickerProps {
  conceptId: Id;
  scope?: string;
  /** Called with the concept at the other end, after the connection was created. */
  onConnected: (otherId: Id) => void;
}

/** Choose how, then with what. The other concept can be created on the way. */
function ConnectionPicker({ conceptId, scope, onConnected }: ConnectionPickerProps) {
  const types = useEntities(selectRelationshipTypes);
  const topicIds = useEntities((state) => state.concepts.get(conceptId)?.topicIds) ?? [];
  const last = useLastConnection();
  const [excluded] = useState(() => new Set([conceptId]));

  const connect = (getOther: (tx: Tx) => Id) => {
    const otherId = transact({ label: 'Add connection', scope }, (tx) => {
      const other = getOther(tx);
      createRelationship(tx, {
        sourceId: last.outgoing ? conceptId : other,
        targetId: last.outgoing ? other : conceptId,
        typeId: last.typeId,
      });
      return other;
    });
    onConnected(otherId);
  };

  return (
    <div className="flex flex-col">
      <select
        aria-label="Kind of connection"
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
        onCreate={(title) => connect((tx) => createConcept(tx, { title, topicIds }).id)}
        className="rounded-none shadow-none"
      />
    </div>
  );
}

export function openConnectionPicker(
  anchor: PopupAnchor,
  options: Omit<ConnectionPickerProps, 'onConnected'> & { onConnected?: (otherId: Id) => void },
): void {
  openPopover(anchor, (close) => (
    <ConnectionPicker
      {...options}
      onConnected={(otherId) => {
        close();
        options.onConnected?.(otherId);
      }}
    />
  ));
}
