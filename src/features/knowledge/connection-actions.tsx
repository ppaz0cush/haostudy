import { ArrowLeftRight, Pencil, Shapes, Trash2 } from 'lucide-react';
import { selectRelationshipTypes, transact, undoHandle, useEntities } from '@/data';
import {
  changeRelationshipType,
  deleteRelationships,
  reverseRelationship,
  updateRelationship,
  type Id,
  type Relationship,
  type RelationshipType,
} from '@/domain';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { Input } from '@/shared/ui/Input';
import { useLastConnection } from './last-connection';

/** How a connection reads from one side, e.g. "uses" or "used by". */
export function connectionPhrase(
  relationship: Relationship,
  type: RelationshipType | undefined,
  outgoing: boolean,
): string {
  if (relationship.label && outgoing) return relationship.label;
  if (!type) return 'related to';
  return outgoing || !relationship.directed ? type.name : type.inverseName;
}

/** The kinds of connection to choose from; the current one is checked. */
export function connectionTypeMenu(id: Id, scope?: string): MenuEntry[] {
  const state = useEntities.getState();
  const current = state.relationships.get(id)?.typeId;
  return selectRelationshipTypes(state).map((type) => ({
    label: type.name,
    tone: type.color,
    checked: type.id === current,
    onSelect: () => {
      useLastConnection.setState({ typeId: type.id, outgoing: true });
      transact({ label: 'Change connection type', scope }, (tx) =>
        changeRelationshipType(tx, id, type.id),
      );
    },
  }));
}

/** Changes to one connection, shared by the detail panel and boards. `scope` selects the undo stack. */
export function connectionMenu(
  id: Id,
  anchor: PopupAnchor,
  { scope, extra = [] }: { scope?: string; extra?: MenuEntry[] } = {},
): MenuEntry[] {
  const state = useEntities.getState();
  const relationship = state.relationships.get(id);
  if (!relationship) return [];
  const run = (label: string, operation: Parameters<typeof transact>[1]) =>
    transact({ label, scope }, operation);
  return [
    {
      type: 'submenu',
      label: 'Type',
      icon: Shapes,
      items: connectionTypeMenu(id, scope),
    },
    {
      label: 'Edit label…',
      icon: Pencil,
      onSelect: () => editConnectionLabel(id, anchor, scope),
    },
    {
      label: 'Has a direction',
      checked: relationship.directed,
      onSelect: () =>
        run('Change direction', (tx) =>
          updateRelationship(tx, id, { directed: !relationship.directed }),
        ),
    },
    {
      label: 'Reverse direction',
      icon: ArrowLeftRight,
      disabled: !relationship.directed,
      onSelect: () => run('Reverse connection', (tx) => reverseRelationship(tx, id)),
    },
    ...extra,
    { type: 'separator' },
    {
      label: 'Delete connection',
      icon: Trash2,
      danger: true,
      hint: extra.length > 0 ? 'everywhere' : undefined,
      onSelect: () => {
        run('Delete connection', (tx) => deleteRelationships(tx, [id]));
        toast({
          title: 'Connection deleted',
          action: { label: 'Undo', onClick: undoHandle(scope) },
        });
      },
    },
  ];
}

export const openConnectionMenu = (id: Id, anchor: PopupAnchor): void =>
  openMenu(anchor, connectionMenu(id, anchor));

export function editConnectionLabel(id: Id, anchor: PopupAnchor, scope?: string): void {
  const state = useEntities.getState();
  const relationship = state.relationships.get(id);
  if (!relationship) return;
  const typeName = state.relationshipTypes.get(relationship.typeId)?.name ?? '';
  openPopover(anchor, (close) => (
    <form
      className="p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const label = String(new FormData(event.currentTarget).get('label')).trim();
        transact({ label: 'Edit connection label', scope }, (tx) =>
          updateRelationship(tx, id, { label }),
        );
        close();
      }}
    >
      <Input
        name="label"
        aria-label="Connection label"
        autoFocus
        defaultValue={relationship.label}
        placeholder={typeName}
        className="w-60"
      />
      <p className="mt-1.5 px-0.5 text-xs text-fg-faint">Empty shows the type: “{typeName}”</p>
    </form>
  ));
}
