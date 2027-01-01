import {
  ExternalLink,
  MessageSquareText,
  FoldVertical,
  Link2,
  ListPlus,
  PaintBucket,
  Palette,
  Pencil,
  Plus,
  Spline,
  Trash2,
  Type,
  Unlink,
  Unplug,
} from 'lucide-react';

import { findBranch, parentOf, tonesOn } from '@/domain';
import { textIn } from '@/shared/lib/form-text';
import { colorEntries } from '@/shared/ui/color-menu';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import type { MapEditing } from './editing';

export interface BranchCommands {
  /** Null when it leads nowhere that exists. */
  open: ((event: { ctrlKey: boolean; metaKey: boolean }) => void) | null;
  /** To a concept that exists. */
  isPointing: boolean;
  link: (anchor: PopupAnchor) => void;
  related: ((anchor: PopupAnchor) => void) | null;
  note: (anchor: PopupAnchor) => void;
}

/** A menu gives the focus back when it closes, which would end the writing at once. */
const afterMenu = (write: () => void) => () => void setTimeout(write);

/** The colors for one branch, and for everything below it. */
export function colorMenu(
  editing: MapEditing,
  id: string,
): [colors: MenuEntry & { type: 'submenu' }, ...below: MenuEntry[]] {
  const { map } = editing.store.getState();
  const branch = findBranch(map.root, id);
  const isAlone = branch?.isLoose || !parentOf(map.root, id);
  return [
    {
      type: 'submenu',
      label: 'Color',
      icon: Palette,
      items: [
        ...colorEntries(tonesOn(map).get(id), (tone) => editing.color(id, tone)),
        ...(isAlone
          ? []
          : [
              { type: 'separator' } as const,
              { label: 'Like the branch above it', onSelect: () => editing.color(id, null) },
            ]),
      ],
    },
    ...(branch?.children.some(({ isLoose }) => !isLoose)
      ? [
          {
            label: 'Color everything below too',
            icon: PaintBucket,
            onSelect: () => editing.colorBelow(id),
          },
        ]
      : []),
  ];
}

/** Right click on a branch. */
export function branchMenu(
  editing: MapEditing,
  id: string,
  anchor: PopupAnchor,
  { open, isPointing, link, related, note }: BranchCommands,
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
    {
      label: isPointing ? 'Point to another concept…' : 'Point to a concept…',
      icon: Link2,
      shortcut: '@',
      onSelect: () => link(anchor),
    },
    {
      label: branch.note ? 'Edit note' : 'Add a note',
      icon: MessageSquareText,
      onSelect: afterMenu(() => note(anchor)),
    },
    ...(branch.link && !branch.isNamed
      ? [{ label: 'Show its title', icon: Type, onSelect: () => editing.showTitle(id) }]
      : []),
    ...(branch.link
      ? [
          {
            label: 'Take off the concept',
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
    { type: 'separator' },
    ...colorMenu(editing, id),
    ...(isRoot
      ? []
      : ([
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
export const drawnLineMenu = (
  editing: MapEditing,
  id: string,
  anchor: PopupAnchor,
  onNote: () => void,
): MenuEntry[] => [
  { label: 'Note…', icon: MessageSquareText, onSelect: afterMenu(onNote) },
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
