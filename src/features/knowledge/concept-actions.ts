import {
  Archive,
  ArchiveRestore,
  Compass,
  CopyPlus,
  Copy,
  ExternalLink,
  History,
  PanelRight,
  Pencil,
  Tags,
  Trash2,
  Flag,
  CircleDashed,
} from 'lucide-react';
import { transact, undoHandle, useEntities } from '@/data';
import {
  deleteConcepts,
  setConceptsArchived,
  updateConcepts,
  type Concept,
  type ConceptPatch,
  type Id,
} from '@/domain';
import { openHistory } from '@/features/history';
import { openTopicPicker } from '@/features/topics';
import { routes } from '@/navigation';
import { live } from '@/shared/lib/live';
import { plural } from '@/shared/lib/format';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';

const NONE: readonly Id[] = [];

/** All changes to concepts made from the interface, with their wording and undo. */
export const conceptActions = {
  /** `scope` selects the undo history; boards pass their own. */
  update(ids: readonly Id[], patch: ConceptPatch, label: string, scope?: string): void {
    transact({ label, scope }, (tx) => updateConcepts(tx, ids, patch));
    if (ids.length > 1) {
      toast({
        title: `${label} for ${plural(ids.length, 'concept')}`,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    }
  },

  setArchived(ids: readonly Id[], archived: boolean): void {
    transact({ label: `${archived ? 'Archive' : 'Restore'} ${describe(ids)}` }, (tx) =>
      setConceptsArchived(tx, ids, archived),
    );
    toast({
      title: `${archived ? 'Archived' : 'Restored'} ${describe(ids)}`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  remove(ids: readonly Id[]): void {
    const title = `Deleted ${describe(ids)}`;
    transact({ label: `Delete ${describe(ids)}` }, (tx) => deleteConcepts(tx, ids));
    toast({
      title,
      description: `${ids.length === 1 ? 'It is' : 'They are'} in the trash, with ${ids.length === 1 ? 'its' : 'their'} connections and places on boards.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  chooseStatus(anchor: PopupAnchor, ids: readonly Id[], current?: Concept['status']): void {
    openMenu(anchor, statusEntries(ids, current));
  },

  choosePriority(anchor: PopupAnchor, ids: readonly Id[], current?: Concept['priority']): void {
    openMenu(anchor, priorityEntries(ids, current));
  },

  /** With several concepts, topics are added to all of them. */
  chooseTopics(anchor: PopupAnchor, ids: readonly Id[]): void {
    const [id] = ids;
    if (ids.length === 1 && id) {
      openTopicPicker(
        anchor,
        live(useEntities, (state) => state.concepts.get(id)?.topicIds ?? NONE),
        (topicIds) => conceptActions.update([id], { topicIds }, 'Set topics'),
      );
      return;
    }
    openTopicPicker(anchor, { get: () => NONE, subscribe: () => () => {} }, (added) => {
      transact({ label: 'Add topic' }, (tx) => {
        for (const conceptId of ids) {
          const topicIds = tx.get('concepts', conceptId)?.topicIds ?? NONE;
          updateConcepts(tx, [conceptId], { topicIds: [...new Set([...topicIds, ...added])] });
        }
      });
      toast({
        title: `Added topic to ${plural(ids.length, 'concept')}`,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    });
  },
};

function describe(ids: readonly Id[]): string {
  const [id] = ids;
  const title = id && useEntities.getState().concepts.get(id)?.title;
  return ids.length === 1 && title ? `“${title}”` : plural(ids.length, 'concept');
}

const statusEntries = (ids: readonly Id[], current?: Concept['status']): MenuEntry[] =>
  STATUS_CHOICES.map(({ value, label, tone }) => ({
    label,
    tone,
    checked: value === current,
    onSelect: () => conceptActions.update(ids, { status: value }, 'Set status'),
  }));

const priorityEntries = (ids: readonly Id[], current?: Concept['priority']): MenuEntry[] =>
  PRIORITY_CHOICES.map(({ value, label, tone }) => ({
    label,
    tone,
    checked: value === current,
    onSelect: () => conceptActions.update(ids, { priority: value }, 'Set priority'),
  }));

interface ConceptMenuOptions {
  /** Left out where the concept is open already. */
  open?: (id: Id) => void;
  navigate: (path: string) => void;
  /** Where popovers opened from the menu are attached. */
  anchor: PopupAnchor;
  addToBoard?: (ids: readonly Id[]) => void;
  rename?: (id: Id) => void;
}

/** Context menu for one or several concepts outside of boards. */
export function conceptMenu(
  concepts: readonly Concept[],
  { open, navigate, anchor, addToBoard, rename }: ConceptMenuOptions,
): MenuEntry[] {
  const [first] = concepts;
  if (!first) return [];
  const ids = concepts.map((concept) => concept.id);
  const single = concepts.length === 1;
  const archived = concepts.every((concept) => concept.archivedAt !== null);
  return [
    ...(single
      ? ([
          ...(open
            ? [
                {
                  label: 'Open',
                  icon: PanelRight,
                  shortcut: 'enter',
                  onSelect: () => open(first.id),
                },
              ]
            : []),
          {
            label: 'Open in new tab',
            icon: ExternalLink,
            onSelect: () => window.open(routes.concept(first.id), '_blank'),
          },
          ...(rename
            ? [
                {
                  label: 'Rename',
                  icon: Pencil,
                  shortcut: 'f2',
                  onSelect: () => rename(first.id),
                },
              ]
            : []),
          {
            label: 'Explore connections',
            icon: Compass,
            onSelect: () => navigate(routes.explore(first.id)),
          },
          {
            label: 'Copy link',
            icon: Copy,
            onSelect: () =>
              void navigator.clipboard.writeText(window.location.origin + routes.concept(first.id)),
          },
          {
            label: 'Version history…',
            icon: History,
            onSelect: () => openHistory({ collection: 'concepts', id: first.id }),
          },
          { type: 'separator' },
        ] satisfies MenuEntry[])
      : ([{ type: 'label', label: plural(concepts.length, 'concept') }] satisfies MenuEntry[])),
    {
      type: 'submenu',
      label: 'Status',
      icon: CircleDashed,
      items: statusEntries(ids, single ? first.status : undefined),
    },
    {
      type: 'submenu',
      label: 'Priority',
      icon: Flag,
      items: priorityEntries(ids, single ? first.priority : undefined),
    },
    {
      label: single ? 'Topics…' : 'Add topics…',
      icon: Tags,
      onSelect: () => conceptActions.chooseTopics(anchor, ids),
    },
    ...(addToBoard
      ? [{ label: 'Add to board…', icon: CopyPlus, onSelect: () => addToBoard(ids) }]
      : []),
    { type: 'separator' },
    archived
      ? {
          label: 'Restore',
          icon: ArchiveRestore,
          onSelect: () => conceptActions.setArchived(ids, false),
        }
      : { label: 'Archive', icon: Archive, onSelect: () => conceptActions.setArchived(ids, true) },
    {
      label: 'Delete everywhere',
      icon: Trash2,
      danger: true,
      onSelect: () => conceptActions.remove(ids),
    },
  ];
}
