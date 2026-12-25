import { selectRelationshipTypes, useEntities } from '@/data';
import { isSameConnection, type Id } from '@/domain';
import { useLastConnection } from '@/features/knowledge';
import type { MenuEntry } from '@/shared/ui/menu-types';

/**
 * Offered when a connection was drawn that exists already. Choosing another kind adds a connection, because
 * changing the existing one would change it on every board.
 */
export function anotherConnectionMenu(
  sourceId: Id,
  targetId: Id,
  connect: (typeId: Id) => void,
): MenuEntry[] {
  const state = useEntities.getState();
  const relationships = [...state.relationships.values()];
  return [
    { type: 'label', label: 'Add another connection' },
    ...selectRelationshipTypes(state).map(({ id: typeId, name, color, directed }) => ({
      label: name,
      tone: color,
      checked: relationships.some((existing) =>
        isSameConnection(existing, { sourceId, targetId, typeId, directed }),
      ),
      onSelect: () => {
        useLastConnection.setState({ typeId, outgoing: true });
        connect(typeId);
      },
    })),
  ];
}
