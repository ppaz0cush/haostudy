import { ArrowLeftRight, MessageSquareText, Pencil, Shapes, Trash2 } from 'lucide-react';
import { selectRelationshipTypes, transact, undoHandle, useEntities } from '@/data';
import {
  changeRelationshipType,
  createRelationship,
  deleteRelationships,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  reverseRelationship,
  updateRelationship,
  type Id,
} from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import type { MenuEntry, MenuItem, PopupAnchor } from '@/shared/ui/menu-types';
import { toast } from '@/shared/ui/toast';
import { editWords } from './edit-words';
import { showNoteOn } from './note';

/** The kind of line used last; the next one usually is of the same kind. */
export const useLastKind = createPersistedStore('last-line', {
  typeId: z.string().catch(FALLBACK_RELATIONSHIP_TYPE_ID),
});

/** Draws a line between two concepts, which is everywhere then. The one that says the same already, if there is one. */
export const drawLine = (sourceId: Id, targetId: Id, typeId = useLastKind.getState().typeId) =>
  transact({ label: 'Draw line' }, (tx) => createRelationship(tx, { sourceId, targetId, typeId }))
    ?.id ?? null;

/** The kinds to choose from; the current one is checked. */
export const kindEntries = (current: Id | undefined, onChoose: (typeId: Id) => void): MenuItem[] =>
  selectRelationshipTypes(useEntities.getState()).map(({ id, name, color }) => ({
    label: name,
    tone: color,
    checked: id === current,
    onSelect: () => {
      useLastKind.setState({ typeId: id });
      onChoose(id);
    },
  }));

export const nameOfKind = (typeId: Id | undefined): string =>
  useEntities.getState().relationshipTypes.get(typeId ?? '')?.name ?? '';

/** What a line says: his own words, or the name of its kind. */
export const wordsOfLine = (id: Id): string => {
  const line = useEntities.getState().relationships.get(id);
  return line?.label || nameOfKind(line?.typeId) || 'this line';
};

/** With "his own words", right after a line was drawn. */
export const lineKindMenu = (id: Id, anchor: PopupAnchor): MenuEntry[] => [
  ...kindEntries(useEntities.getState().relationships.get(id)?.typeId, (typeId) =>
    transact({ label: 'Change kind of line' }, (tx) => changeRelationshipType(tx, id, typeId)),
  ),
  { type: 'separator' },
  { label: 'Words of your own…', icon: Pencil, onSelect: () => editLineWords(id, anchor) },
];

export function editLineWords(id: Id, anchor: PopupAnchor): void {
  const line = useEntities.getState().relationships.get(id);
  if (!line) return;
  const kind = nameOfKind(line.typeId);
  editWords(anchor, {
    label: 'Words on the line',
    value: line.label,
    placeholder: kind,
    hint: `Without any, it says “${kind}”.`,
    onCommit: (label) =>
      transact({ label: 'Write on line' }, (tx) => updateRelationship(tx, id, { label })),
  });
}

/** The note of a line is the same on every graph. */
export function showLineNote(
  id: Id,
  anchor: Element | DOMRect,
  isWriting: boolean,
  { readOnly = false, onChanged }: { readOnly?: boolean; onChanged?: () => void } = {},
): void {
  const line = useEntities.getState().relationships.get(id);
  if (!line) return;
  showNoteOn(wordsOfLine(id), {
    anchor,
    isWriting,
    readOnly,
    value: line.note,
    onChange: (note) => {
      transact({ label: 'Change note', mergeKey: `note ${id}` }, (tx) =>
        updateRelationship(tx, id, { note }),
      );
      onChanged?.();
    },
  });
}

export function removeLine(id: Id): void {
  transact({ label: 'Delete line' }, (tx) => deleteRelationships(tx, [id]));
  toast({
    title: 'Line deleted everywhere',
    description: 'These two concepts are not connected by it on any graph any more.',
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

/** Everything that can be done with a line between two concepts. `extra` is what only one graph can do. */
export function lineMenu(
  id: Id,
  anchor: PopupAnchor,
  extra: readonly MenuEntry[] = [],
): MenuEntry[] {
  const line = useEntities.getState().relationships.get(id);
  if (!line) return [];
  const at = anchor instanceof Element ? anchor : new DOMRect(anchor.x, anchor.y, 0, 0);
  return [
    { type: 'submenu', label: 'Kind', icon: Shapes, items: lineKindMenu(id, anchor) },
    { label: 'Words of your own…', icon: Pencil, onSelect: () => editLineWords(id, anchor) },
    {
      label: line.note ? 'Edit note' : 'Add a note',
      icon: MessageSquareText,
      // The menu gives the keyboard back when it closes, and the note would close with that.
      onSelect: () => void setTimeout(() => showLineNote(id, at, true)),
    },
    {
      label: 'Has a direction',
      checked: line.directed,
      onSelect: () =>
        transact({ label: 'Change direction' }, (tx) =>
          updateRelationship(tx, id, { directed: !line.directed }),
        ),
    },
    {
      label: 'Turn it around',
      icon: ArrowLeftRight,
      disabled: !line.directed,
      onSelect: () => transact({ label: 'Turn line around' }, (tx) => reverseRelationship(tx, id)),
    },
    ...extra,
    { type: 'separator' },
    {
      label: 'Delete line',
      icon: Trash2,
      danger: true,
      hint: 'everywhere',
      onSelect: () => removeLine(id),
    },
  ];
}
