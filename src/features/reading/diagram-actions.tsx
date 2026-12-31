import { ArrowLeft, ArrowRight, Copy, Pencil, Trash2 } from 'lucide-react';
import { copyDrawing, undoHandle } from '@/data';
import {
  addLayer,
  freeName,
  moveLayer,
  removeBlock,
  removeLayer,
  type Diagram,
  type DiagramLayer,
  type Id,
} from '@/domain';
import { createEmptyDrawing } from '@/features/drawings';
import { copyLink } from '@/navigation';
import { reasonOf } from '@/shared/lib/format';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import type { TextAccess } from './text-access';

export const toastRemoved = (title: string) =>
  toast({ title, action: { label: 'Undo', onClick: undoHandle() } });

export async function removeDiagram(
  text: TextAccess,
  { id, name }: Diagram,
  onRemoved: () => void,
): Promise<void> {
  const isSure = await confirm({
    title: `Delete the diagram “${name}”?`,
    description: 'All of its layers and the notes of its boxes are deleted with it.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!isSure) return;
  onRemoved();
  text.change?.('Delete diagram', (blocks) => removeBlock(blocks, id));
  toastRemoved(`Deleted the diagram “${name}”`);
}

function insertLayer(
  { change }: TextAccess,
  diagram: Diagram,
  label: string,
  layer: Omit<DiagramLayer, 'blockId'> & { behindId?: Id },
): Id | null {
  let created: Id | null = null;
  const taken = diagram.layers.map(({ name }) => name);
  change?.(label, (blocks) => {
    const added = addLayer(blocks, diagram.id, { ...layer, name: freeName(layer.name, taken) });
    created = added.blockId;
    return added.blocks;
  });
  return created;
}

/** A new layer starts empty. Returns its block. */
export const createLayer = (text: TextAccess, diagram: Diagram): Id | null =>
  insertLayer(text, diagram, 'Add layer', { name: 'Layer', drawingId: createEmptyDrawing() });

interface LayerMenuOptions {
  text: TextAccess;
  diagram: Diagram;
  layer: DiagramLayer;
  onRename: () => void;
  onDuplicated: (blockId: Id) => void;
  onDeleted: () => void;
}

export function layerMenu({
  text,
  diagram,
  layer,
  onRename,
  onDuplicated,
  onDeleted,
}: LayerMenuOptions): MenuEntry[] {
  const { blockId, name, drawingId, width } = layer;
  const { layers } = diagram;
  const index = layers.findIndex((other) => other.blockId === blockId);
  const move = (by: -1 | 1) =>
    text.change?.('Move layer', (blocks) => moveLayer(blocks, diagram.id, blockId, by));
  /** Its boxes lead to the same notes. */
  const duplicate = async () => {
    try {
      const copy = { name: `${name} 2`, drawingId: await copyDrawing(drawingId), width };
      const id = insertLayer(text, diagram, 'Duplicate layer', { ...copy, behindId: blockId });
      if (id) onDuplicated(id);
    } catch (error) {
      toast({ title: 'The layer could not be duplicated', description: reasonOf(error) });
    }
  };
  return [
    { label: 'Rename', icon: Pencil, onSelect: onRename },
    { label: 'Duplicate layer', icon: Copy, onSelect: () => void duplicate() },
    { label: 'Move left', icon: ArrowLeft, disabled: index === 0, onSelect: () => move(-1) },
    {
      label: 'Move right',
      icon: ArrowRight,
      disabled: index === layers.length - 1,
      onSelect: () => move(1),
    },
    ...(text.addressOf ? [copyLink(text.addressOf(blockId))] : []),
    { type: 'separator' },
    {
      label: 'Delete layer',
      icon: Trash2,
      danger: true,
      // A diagram has something to show at any time.
      disabled: layers.length < 2,
      onSelect: () => {
        onDeleted();
        text.change?.('Delete layer', (blocks) => removeLayer(blocks, diagram.id, blockId));
        toastRemoved(`Deleted the layer “${name}”`);
      },
    },
  ];
}
