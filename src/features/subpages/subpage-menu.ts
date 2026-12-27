import {
  ArrowDown,
  ArrowUp,
  CornerUpRight,
  FileMinus,
  FilePlus,
  Files,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useEntities } from '@/data';
import { possibleParents, subpagesIn, type Id, type Subpage, type SubpageScope } from '@/domain';
import { copyLink, openInNewTab, routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { PLACES } from './places';
import { openNewSubpage, openSubpageName, subpageActions } from './subpage-actions';

interface SubpageMenuOptions {
  /** Shows a page that was created in this one. */
  open: (subpage: Subpage) => void;
  /** Something was moved into this page, or into the main page itself (null). */
  onMoved?: (parentId: Id | null) => void;
  onDeleted?: () => void;
}

/** Context menu of a page. What asks for a name opens at the same place as the menu. */
export function subpageMenu(
  subpage: Subpage,
  anchor: PopupAnchor,
  { open, onMoved, onDeleted }: SubpageMenuOptions,
): MenuEntry[] {
  const { id, scope, parentId } = subpage;
  const all = [...useEntities.getState().subpages.values()];
  const siblings = subpagesIn(all, subpage);
  const place = siblings.findIndex((other) => other.id === id);
  const moveTo = (target: Id | null) => {
    if (subpageActions.moveTo(id, target)) onMoved?.(target);
  };
  const parents = possibleParents(all, subpage).filter((parent) => parent.id !== parentId);
  return [
    openInNewTab(routes.subpage(subpage)),
    copyLink(routes.subpage(subpage)),
    {
      label: 'Rename…',
      icon: Pencil,
      onSelect: () => openSubpageName(anchor, id),
    },
    ...(parentId === null
      ? [
          {
            label: 'New page in it…',
            icon: FilePlus,
            onSelect: () => openNewSubpage(anchor, { scope, parentId: id }, open),
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Move up',
      icon: ArrowUp,
      disabled: place <= 0,
      onSelect: () => subpageActions.moveBy(id, -1),
    },
    {
      label: 'Move down',
      icon: ArrowDown,
      disabled: place === siblings.length - 1,
      onSelect: () => subpageActions.moveBy(id, 1),
    },
    ...(parents.length > 0 || parentId !== null
      ? [
          {
            type: 'submenu' as const,
            label: 'Move to',
            icon: CornerUpRight,
            items: [
              ...(parentId === null
                ? []
                : [{ label: PLACES[scope].name, onSelect: () => moveTo(null) }]),
              ...parents.map((parent) => ({
                label: parent.name,
                onSelect: () => moveTo(parent.id),
              })),
            ],
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Delete page',
      icon: Trash2,
      danger: true,
      onSelect: () => {
        subpageActions.remove(subpage);
        onDeleted?.();
      },
    },
  ];
}

/** The entry with which the menu of a record, or of several, puts them on pages. */
export const choosePagesEntry = (
  scope: SubpageScope,
  ids: readonly Id[],
  anchor: PopupAnchor,
  undoScope?: string,
): MenuEntry => ({
  label: ids.length === 1 ? 'Pages…' : 'Add to page…',
  icon: Files,
  shortcut: SHORTCUTS.tableSubpages.keys,
  onSelect: () => subpageActions.choose(scope, anchor, ids, undoScope),
});

/** Takes them off the page that they are shown on. Nothing where they are not shown on one. */
export const takeOffEntries = (ids: readonly Id[], subpage: Subpage | undefined): MenuEntry[] =>
  subpage
    ? [
        {
          label: `Remove from “${subpage.name}”`,
          icon: FileMinus,
          onSelect: () => subpageActions.takeOff(ids, subpage),
        },
      ]
    : [];
