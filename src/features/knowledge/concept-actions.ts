import {
  Archive,
  ArchiveRestore,
  Compass,
  CopyPlus,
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
  type Subpage,
} from '@/domain';
import { openHistory } from '@/features/history';
import { saveAsTemplate } from '@/features/templates';
import { choosePagesEntry, takeOffEntries } from '@/features/subpages';
import { addToAll, openTopicPicker } from '@/features/topics';
import { copyLink, openInNewTab, routes } from '@/navigation';
import { CONCEPT_WORDS, IS_WIKI, TOPIC_WORDS } from '@/shared/config/space';
import { live, NOTHING_CHOSEN } from '@/shared/lib/live';
import { plural } from '@/shared/lib/format';
import { SHORTCUTS } from '@/shared/shortcuts';
import { choiceEntries } from '@/shared/ui/choices';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';

const NONE: readonly Id[] = [];
const WORD = CONCEPT_WORDS.one;

/** All changes to concepts made from the interface, with their wording and undo. */
export const conceptActions = {
  /** `scope` selects the undo history; boards pass their own. */
  update(ids: readonly Id[], patch: ConceptPatch, label: string, scope?: string): void {
    transact({ label, scope }, (tx) => updateConcepts(tx, ids, patch));
    if (ids.length > 1) {
      toast({
        title: `${label} for ${plural(ids.length, WORD)}`,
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
      description: `${ids.length === 1 ? 'It is' : 'They are'} in the trash${IS_WIKI ? '' : `, with ${ids.length === 1 ? 'its' : 'their'} connections and places on boards`}.`,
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
        (topicIds) => conceptActions.update([id], { topicIds }, `Set ${TOPIC_WORDS.many}`),
      );
      return;
    }
    openTopicPicker(
      anchor,
      NOTHING_CHOSEN,
      addToAll(ids, {
        what: TOPIC_WORDS.one,
        noun: WORD,
        linksOf: (tx, conceptId) => tx.get('concepts', conceptId)?.topicIds,
        setLinks: (tx, conceptId, topicIds) => updateConcepts(tx, [conceptId], { topicIds }),
      }),
    );
  },
};

function describe(ids: readonly Id[]): string {
  const [id] = ids;
  const title = id && useEntities.getState().concepts.get(id)?.title;
  return ids.length === 1 && title ? `“${title}”` : plural(ids.length, WORD);
}

const statusEntries = (ids: readonly Id[], current?: Concept['status']) =>
  choiceEntries(STATUS_CHOICES, current, (status) =>
    conceptActions.update(ids, { status }, 'Set status'),
  );

const priorityEntries = (ids: readonly Id[], current?: Concept['priority']) =>
  choiceEntries(PRIORITY_CHOICES, current, (priority) =>
    conceptActions.update(ids, { priority }, 'Set priority'),
  );

interface ConceptMenuOptions {
  /** Left out where the concept is open already. */
  open?: (id: Id) => void;
  navigate: (path: string) => void;
  /** Where popovers opened from the menu are attached. */
  anchor: PopupAnchor;
  addToBoard?: (ids: readonly Id[]) => void;
  rename?: (id: Id) => void;
  /** The page in Knowledge that the concepts are shown on. */
  subpage?: Subpage | undefined;
  /** Called before they disappear. */
  onDeleted?: (() => void) | undefined;
}

/** Context menu for one or several concepts outside of boards. */
export function conceptMenu(
  concepts: readonly Concept[],
  { open, navigate, anchor, addToBoard, rename, subpage, onDeleted }: ConceptMenuOptions,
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
                  shortcut: SHORTCUTS.tableOpen.keys,
                  onSelect: () => open(first.id),
                },
              ]
            : []),
          openInNewTab(routes.concept(first.id)),
          ...(rename
            ? [
                {
                  label: 'Rename',
                  icon: Pencil,
                  shortcut: SHORTCUTS.tableRename.keys,
                  onSelect: () => rename(first.id),
                },
              ]
            : []),
          ...(IS_WIKI
            ? []
            : [
                {
                  label: 'Explore connections',
                  icon: Compass,
                  onSelect: () => navigate(routes.explore(first.id)),
                },
              ]),
          copyLink(routes.concept(first.id)),
          {
            label: 'Version history…',
            icon: History,
            onSelect: () => openHistory({ collection: 'concepts', id: first.id }),
          },
          saveAsTemplate(first, anchor, navigate),
          { type: 'separator' },
        ] satisfies MenuEntry[])
      : ([{ type: 'label', label: plural(concepts.length, WORD) }] satisfies MenuEntry[])),
    ...(IS_WIKI
      ? []
      : ([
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
        ] satisfies MenuEntry[])),
    {
      label: single ? `${TOPIC_WORDS.title}…` : `Add ${TOPIC_WORDS.many}…`,
      icon: Tags,
      onSelect: () => conceptActions.chooseTopics(anchor, ids),
    },
    choosePagesEntry('concepts', ids, anchor),
    ...(addToBoard && !IS_WIKI
      ? [{ label: 'Add to board…', icon: CopyPlus, onSelect: () => addToBoard(ids) }]
      : []),
    { type: 'separator' },
    ...takeOffEntries(ids, subpage),
    archived
      ? {
          label: 'Restore',
          icon: ArchiveRestore,
          onSelect: () => conceptActions.setArchived(ids, false),
        }
      : { label: 'Archive', icon: Archive, onSelect: () => conceptActions.setArchived(ids, true) },
    {
      label: IS_WIKI ? 'Delete' : 'Delete everywhere',
      icon: Trash2,
      danger: true,
      onSelect: () => {
        onDeleted?.();
        conceptActions.remove(ids);
      },
    },
  ];
}
