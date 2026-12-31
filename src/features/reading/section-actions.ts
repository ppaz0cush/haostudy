import {
  ArrowDown,
  ArrowUp,
  IndentDecrease,
  IndentIncrease,
  Pencil,
  Plus,
  Trash2,
  Workflow,
} from 'lucide-react';
import {
  addSection,
  addToSection,
  createDiagramBlock,
  diagramsIn,
  freeName,
  moveSection,
  nestSection,
  removeSection,
  renameHeading,
  type Id,
  type Section,
} from '@/domain';
import { createEmptyDrawing } from '@/features/drawings';
import { copyLink } from '@/navigation';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { toastRemoved } from './diagram-actions';
import type { Edit, Go, TextAccess } from './text-access';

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
  onGo: Go;
}

export function sectionMenu({
  text: { blocks, change, addressOf },
  section: { blockId, text: name },
  isEditing,
  onRename,
  onAdd,
  onGo,
}: SectionMenuOptions): MenuEntry[] {
  const link = addressOf ? [copyLink(addressOf(blockId))] : [];
  if (!isEditing || !change) return link;
  const step = (label: string, icon: MenuIcon, edit: Edit) => ({
    label,
    icon,
    disabled: edit(blocks) === blocks,
    onSelect: () => change(label, edit),
  });
  const addDiagram = () => {
    const taken = diagramsIn(blocks).map((diagram) => diagram.name);
    const diagram = createDiagramBlock(freeName(name, taken), createEmptyDrawing());
    change('Add diagram', (now) => addToSection(now, blockId, diagram));
    onGo(diagram.id);
  };
  return [
    { label: 'Rename', icon: Pencil, onSelect: onRename },
    { label: 'New section below', icon: Plus, onSelect: onAdd },
    { label: 'Add diagram', icon: Workflow, onSelect: addDiagram },
    { type: 'separator' },
    step('Move up', ArrowUp, (now) => moveSection(now, blockId, -1)),
    step('Move down', ArrowDown, (now) => moveSection(now, blockId, 1)),
    step('Move in', IndentIncrease, (now) => nestSection(now, blockId, 1)),
    step('Move out', IndentDecrease, (now) => nestSection(now, blockId, -1)),
    { type: 'separator' },
    ...link,
    {
      label: 'Delete section',
      icon: Trash2,
      danger: true,
      onSelect: () => {
        change('Delete section', (now) => removeSection(now, blockId));
        toastRemoved(`Deleted “${name}” with its text`);
      },
    },
  ];
}
type MenuIcon = typeof Pencil;
