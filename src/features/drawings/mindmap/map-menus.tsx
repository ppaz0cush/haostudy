import {
  ExternalLink,
  Lightbulb,
  MessageSquareText,
  FoldVertical,
  Link2,
  ListPlus,
  Palette,
  Pencil,
  Plus,
  Spline,
  Trash2,
  Type,
  Unlink,
  Unplug,
} from 'lucide-react';

import { COLORS, findBranch, type ColorName } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import type { MapEditing } from './editing';

export interface BranchCommands {
  /** Null when it leads nowhere that exists. */
  open: ((event: { ctrlKey: boolean; metaKey: boolean }) => void) | null;
  link: ((anchor: PopupAnchor) => void) | null;
  related: ((anchor: PopupAnchor) => void) | null;
  /** In Tech and Life. Null for what is a concept, or has no words. */
  makeConcept?: (() => void) | null;
  note?: (anchor: PopupAnchor) => void;
}

/** A menu gives the focus back when it closes, which would end the writing at once. */
const afterMenu = (write: () => void) => () => void setTimeout(write);
const capitalized = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** Right click on a branch. */
export function branchMenu(
  editing: MapEditing,
  id: string,
  anchor: PopupAnchor,
  { open, link, related, makeConcept, note }: BranchCommands,
): MenuEntry[] {
  const { map } = editing.store.getState();
  const branch = findBranch(map.root, id);
  if (!branch) return [];
  const isRoot = branch === map.root;
  return [
    {
      label: 'Add branch below it',
      icon: Plus,
      shortcut: 'tab',
      onSelect: afterMenu(() => editing.add(id, 'child')),
    },
    ...(isRoot
      ? []
      : [
          {
            label: 'Add branch beside it',
            icon: ListPlus,
            shortcut: 'enter',
            onSelect: afterMenu(() => editing.add(id, 'sibling')),
          },
        ]),
    {
      label: 'Edit words',
      icon: Pencil,
      shortcut: 'f2',
      onSelect: afterMenu(() => editing.write(id)),
    },
    { type: 'separator' },
    ...(open ? [{ label: 'Open', icon: ExternalLink, onSelect: () => open(NO_KEYS) }] : []),
    ...(makeConcept
      ? [{ label: 'Make it a concept', icon: Lightbulb, onSelect: makeConcept }]
      : []),
    ...(note
      ? [
          {
            label: branch.note ? 'Edit note' : 'Add a note',
            icon: MessageSquareText,
            onSelect: afterMenu(() => note(anchor)),
          },
        ]
      : []),
    ...(link
      ? [
          {
            label: IS_NEW
              ? branch.link
                ? 'Point to another concept…'
                : 'Point to a concept…'
              : branch.link
                ? 'Lead to something else…'
                : 'Lead to…',
            icon: Link2,
            shortcut: '@',
            onSelect: () => link(anchor),
          },
        ]
      : []),
    ...(branch.link && !branch.isNamed
      ? [{ label: 'Show its title', icon: Type, onSelect: () => editing.showTitle(id) }]
      : []),
    ...(branch.link
      ? [
          {
            label: IS_NEW ? 'Take off the concept' : 'Remove link',
            icon: Unlink,
            onSelect: () => editing.unlink(id),
          },
        ]
      : []),
    ...(related
      ? [{ label: 'Add what it is connected with…', icon: Plus, onSelect: () => related(anchor) }]
      : []),
    {
      label: 'Connect with another branch',
      icon: Spline,
      onSelect: () => editing.connectFrom(id),
    },
    ...(isRoot
      ? []
      : ([
          { type: 'separator' },
          {
            type: 'submenu',
            label: 'Color',
            icon: Palette,
            items: [
              {
                label: 'Like the branch above it',
                checked: !branch.tone,
                onSelect: () => editing.setTone(id, null),
              },
              ...COLORS.map((tone: ColorName) => ({
                label: capitalized(tone),
                tone,
                checked: branch.tone === tone,
                onSelect: () => editing.setTone(id, tone),
              })),
            ],
          },
          ...(branch.children.length > 0
            ? [
                {
                  label: branch.isFolded ? 'Unfold' : 'Fold',
                  icon: FoldVertical,
                  shortcut: 'space',
                  onSelect: () => editing.toggleFold(id),
                },
              ]
            : []),
          ...(branch.isLoose
            ? []
            : [
                {
                  label: 'Take off its branch',
                  icon: Unplug,
                  onSelect: () => editing.detach(id),
                },
              ]),
          { type: 'separator' },
          {
            label: 'Remove from mindmap',
            icon: Trash2,
            shortcut: 'delete',
            danger: true,
            onSelect: () => editing.remove(id),
          },
        ] satisfies MenuEntry[])),
  ];
}
const NO_KEYS = { ctrlKey: false, metaKey: false };

/** Of a line that exists only on this map. */
export const lineMenu = (
  editing: MapEditing,
  id: string,
  anchor: PopupAnchor,
  onNote?: () => void,
): MenuEntry[] => [
  ...(onNote ? [{ label: 'Note…', icon: MessageSquareText, onSelect: afterMenu(onNote) }] : []),
  { label: 'Words on it…', icon: Pencil, onSelect: () => editLine(editing, id, anchor) },
  { label: 'Turn it around', icon: Spline, onSelect: () => editing.turnLine(id) },
  { type: 'separator' },
  {
    label: 'Remove line',
    icon: Trash2,
    danger: true,
    shortcut: 'delete',
    onSelect: () => editing.removeLine(id),
  },
];

export function editLine(editing: MapEditing, id: string, anchor: PopupAnchor): void {
  const line = editing.store.getState().map.lines.find((one) => one.id === id);
  if (!line) return;
  openPopover(anchor, (close) => (
    <form
      className="w-60 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        editing.setLineText(id, textIn(event.currentTarget, 'words'));
        close();
      }}
    >
      <LineInput
        name="words"
        aria-label="Words on the line"
        placeholder="Words on the line, or none"
        defaultValue={line.text}
        autoFocus
      />
    </form>
  ));
}
