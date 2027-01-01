import { ArrowLeftRight, MessageSquareText, Pencil, Shapes, Trash2 } from 'lucide-react';
import { selectRelationshipTypes, transact, undoHandle, useEntities } from '@/data';
import {
  changeRelationshipType,
  deleteRelationships,
  reverseRelationship,
  updateRelationship,
  type Id,
} from '@/domain';
import { openNote } from '@/features/notes';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

// Package C has the same for graphs in `features/drawings/nodes/lines.tsx`. When that is there, this file goes.

const lineCalled = (id: Id) => useEntities.getState().relationships.get(id);

function wordsOfLine(id: Id): string {
  const line = lineCalled(id);
  const kind = useEntities.getState().relationshipTypes.get(line?.typeId ?? '');
  return line?.label || kind?.name || 'this line';
}

/** The note of a line is the same on every graph. */
export function showLineNote(id: Id, anchor: PopupAnchor, isWriting: boolean): void {
  openNote({
    anchor,
    isWriting,
    value: lineCalled(id)?.note ?? '',
    label: `Note on “${wordsOfLine(id)}”`,
    onChange: (note) =>
      transact({ label: 'Change note' }, (tx) => updateRelationship(tx, id, { note })),
  });
}

function editLineWords(id: Id, anchor: PopupAnchor): void {
  const line = lineCalled(id);
  if (!line) return;
  const kind = useEntities.getState().relationshipTypes.get(line.typeId)?.name ?? '';
  openPopover(anchor, (close) => (
    <form
      className="p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const label = textIn(event.currentTarget, 'words');
        transact({ label: 'Write on line' }, (tx) => updateRelationship(tx, id, { label }));
        close();
      }}
    >
      <LineInput
        name="words"
        aria-label="Words on the line"
        autoFocus
        defaultValue={line.label}
        placeholder={kind}
        className="w-60"
      />
      <p className="mt-1.5 px-0.5 text-xs text-fg-faint">{`Without any, it says “${kind}”.`}</p>
    </form>
  ));
}

function removeLine(id: Id): void {
  transact({ label: 'Delete line' }, (tx) => deleteRelationships(tx, [id]));
  toast({
    title: 'Line deleted',
    description: 'It is gone from every graph as well.',
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

/** Everything that can be done with a line between two concepts. */
export function lineMenu(id: Id, anchor: PopupAnchor): MenuEntry[] {
  const line = lineCalled(id);
  if (!line) return [];
  return [
    {
      type: 'submenu',
      label: 'Kind',
      icon: Shapes,
      items: selectRelationshipTypes(useEntities.getState()).map((kind) => ({
        label: kind.name,
        tone: kind.color,
        checked: kind.id === line.typeId,
        onSelect: () =>
          transact({ label: 'Change kind of line' }, (tx) =>
            changeRelationshipType(tx, id, kind.id),
          ),
      })),
    },
    {
      label: 'Words of your own…',
      icon: Pencil,
      onSelect: () => editLineWords(id, anchor),
    },
    {
      label: line.note ? 'Edit note' : 'Add a note',
      icon: MessageSquareText,
      onSelect: () => showLineNote(id, anchor, true),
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
