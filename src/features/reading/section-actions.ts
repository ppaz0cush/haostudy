import {
  ArrowDown,
  ArrowUp,
  IndentDecrease,
  IndentIncrease,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { undoHandle } from '@/data';
import {
  addSection,
  moveSection,
  nestSection,
  removeSection,
  type Id,
  type Section,
} from '@/domain';
import { copyLink } from '@/navigation';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { toast } from '@/shared/ui/toast';
import type { Edit, TextAccess } from './text-access';

/** Returns the new heading. */
export function createSection(text: TextAccess, behindId: Id | null, name: string): Id {
  let created = '';
  text.change?.('Add section', (blocks) => {
    const { blocks: next, headingId } = addSection(blocks, behindId, name);
    created = headingId;
    return next;
  });
  return created;
}

interface SectionMenuOptions {
  text: TextAccess;
  section: Section;
  isEditing: boolean;
  onRename: () => void;
  onAdd: () => void;
}

export function sectionMenu({
  text: { blocks, change, addressOf },
  section: { blockId, text: name },
  isEditing,
  onRename,
  onAdd,
}: SectionMenuOptions): MenuEntry[] {
  const link = copyLink(addressOf(blockId));
  if (!isEditing || !change) return [link];
  const step = (label: string, icon: MenuIcon, edit: Edit) => ({
    label,
    icon,
    disabled: edit(blocks) === blocks,
    onSelect: () => change(label, edit),
  });
  return [
    { label: 'Rename', icon: Pencil, onSelect: onRename },
    { label: 'New section below', icon: Plus, onSelect: onAdd },
    { type: 'separator' },
    step('Move up', ArrowUp, (now) => moveSection(now, blockId, -1)),
    step('Move down', ArrowDown, (now) => moveSection(now, blockId, 1)),
    step('Move in', IndentIncrease, (now) => nestSection(now, blockId, 1)),
    step('Move out', IndentDecrease, (now) => nestSection(now, blockId, -1)),
    { type: 'separator' },
    link,
    {
      label: 'Delete section',
      icon: Trash2,
      danger: true,
      onSelect: () => {
        change('Delete section', (now) => removeSection(now, blockId));
        toast({
          title: `Deleted “${name}” with its text`,
          action: { label: 'Undo', onClick: undoHandle() },
        });
      },
    },
  ];
}
type MenuIcon = typeof Pencil;
