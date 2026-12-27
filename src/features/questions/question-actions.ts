import {
  Archive,
  ArchiveRestore,
  CircleDashed,
  Flag,
  History,
  Lightbulb,
  PanelRight,
  Pencil,
  SignalHigh,
  Tags,
  Trash2,
  Workflow,
} from 'lucide-react';
import { transact, undoHandle, useEntities } from '@/data';
import {
  correctReview,
  deleteQuestions,
  linkConcepts,
  recordReview,
  removeReview,
  setQuestionsArchived,
  updateQuestions,
  type Confidence,
  type Id,
  type Question,
  type QuestionPatch,
  type Subpage,
  type Tx,
} from '@/domain';
import { openHistory } from '@/features/history';
import { openConceptPicker, PRIORITY_CHOICES, STATUS_CHOICES } from '@/features/knowledge';
import { saveAsTemplate } from '@/features/templates';
import { choosePagesEntry, takeOffEntries } from '@/features/subpages';
import { openTopicPicker } from '@/features/topics';
import { copyLink, openInNewTab, routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { live, type Live } from '@/shared/lib/live';
import { SHORTCUTS } from '@/shared/shortcuts';
import { choiceEntries } from '@/shared/ui/choices';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { RATING_CHOICES } from './labels';

const NONE: readonly Id[] = [];
const UNDO = 'Undo';

/** All changes to questions made from the interface, with their wording and undo. */
export const questionActions = {
  update(ids: readonly Id[], patch: QuestionPatch, label: string): void {
    transact({ label }, (tx) => updateQuestions(tx, ids, patch));
    if (ids.length > 1) {
      toast({
        title: `${label} for ${plural(ids.length, 'question')}`,
        action: { label: UNDO, onClick: undoHandle() },
      });
    }
  },

  setNote(id: Id, note: string): void {
    transact({ label: 'Edit note', mergeKey: `note:${id}` }, (tx) =>
      updateQuestions(tx, [id], { note }),
    );
  },

  setArchived(ids: readonly Id[], archived: boolean): void {
    const subject = plural(ids.length, 'question');
    transact({ label: `${archived ? 'Archive' : 'Restore'} ${subject}` }, (tx) =>
      setQuestionsArchived(tx, ids, archived),
    );
    toast({
      title: `${archived ? 'Archived' : 'Restored'} ${subject}`,
      action: { label: UNDO, onClick: undoHandle() },
    });
  },

  remove(ids: readonly Id[]): void {
    transact({ label: `Delete ${plural(ids.length, 'question')}` }, (tx) =>
      deleteQuestions(tx, ids),
    );
    toast({
      title: `Deleted ${plural(ids.length, 'question')}`,
      description: `${ids.length === 1 ? 'It is' : 'They are'} in the trash. The related knowledge was kept.`,
      action: { label: UNDO, onClick: undoHandle() },
    });
  },

  /**
   * Records how well the answer was recalled. Pass the review when the same attempt is rated
   * again: then it is corrected instead, as long as `correctReview` allows. Returns the review.
   */
  rate(
    id: Id,
    confidence: Confidence,
    reviewId: Id | null = null,
    options?: { atAnyTime: boolean },
  ): Id | null {
    return transact({ label: 'Rate recall' }, (tx) =>
      reviewId && correctReview(tx, reviewId, confidence, options)
        ? reviewId
        : recordReview(tx, id, confidence),
    );
  },

  removeReview(reviewId: Id): void {
    transact({ label: 'Remove review' }, (tx) => removeReview(tx, reviewId));
  },

  chooseStatus: (anchor: PopupAnchor, ids: readonly Id[], current?: Question['status']): void =>
    openMenu(anchor, statusEntries(ids, current)),

  choosePriority: (anchor: PopupAnchor, ids: readonly Id[], current?: Question['priority']): void =>
    openMenu(anchor, priorityEntries(ids, current)),

  chooseConfidence: (
    anchor: PopupAnchor,
    ids: readonly Id[],
    current?: Question['confidence'],
  ): void => openMenu(anchor, confidenceEntries(ids, current)),

  chooseTopics: (anchor: PopupAnchor, ids: readonly Id[]): void =>
    chooseLinks('topicIds', anchor, ids),

  chooseConcepts: (anchor: PopupAnchor, ids: readonly Id[]): void =>
    chooseLinks('conceptIds', anchor, ids),
};

const LINKS = {
  topicIds: { one: 'Set topics', many: 'Add topic' },
  conceptIds: { one: 'Set related knowledge', many: 'Add related knowledge' },
} as const;

/** Edits the links of one question. With several questions, the chosen links are added to all. */
function chooseLinks(key: keyof typeof LINKS, anchor: PopupAnchor, ids: readonly Id[]): void {
  const { one, many } = LINKS[key];
  const [id] = ids;
  const open = (value: Live<readonly Id[]>, onChange: (next: Id[]) => void) => {
    if (key === 'topicIds') return openTopicPicker(anchor, value, onChange);
    // Knowledge that is created on the way belongs to the topics of the question.
    const { topicIds } = useEntities.getState().questions.get(id ?? '') ?? {};
    openConceptPicker(anchor, value, onChange, { topicIds });
  };
  const set = (tx: Tx, questionId: Id, next: readonly Id[]) => {
    if (key === 'conceptIds') linkConcepts(tx, questionId, next);
    else updateQuestions(tx, [questionId], { topicIds: next });
  };
  if (ids.length === 1 && id) {
    open(
      live(useEntities, (state) => state.questions.get(id)?.[key] ?? NONE),
      (next) => transact({ label: one }, (tx) => set(tx, id, next)),
    );
    return;
  }
  open({ get: () => NONE, subscribe: () => () => {} }, (added) => {
    transact({ label: many }, (tx) => {
      for (const questionId of ids) {
        const current = tx.get('questions', questionId)?.[key] ?? NONE;
        set(tx, questionId, [...new Set([...current, ...added])]);
      }
    });
    toast({
      title: `${many} for ${plural(ids.length, 'question')}`,
      action: { label: UNDO, onClick: undoHandle() },
    });
  });
}

const statusEntries = (ids: readonly Id[], current?: Question['status']) =>
  choiceEntries(STATUS_CHOICES, current, (status) =>
    questionActions.update(ids, { status }, 'Set status'),
  );

const priorityEntries = (ids: readonly Id[], current?: Question['priority']) =>
  choiceEntries(PRIORITY_CHOICES, current, (priority) =>
    questionActions.update(ids, { priority }, 'Set priority'),
  );

/** Sets the value by hand. Rating a recall after revealing the answer is a review instead. */
const confidenceEntries = (ids: readonly Id[], current?: Question['confidence']) =>
  choiceEntries(RATING_CHOICES, current === undefined ? undefined : (current ?? 0), (value) =>
    questionActions.update(
      ids,
      { confidence: value === 0 ? null : (value satisfies Confidence) },
      'Set confidence',
    ),
  );

interface QuestionMenuOptions {
  /** Left out where the question is open already. */
  open?: (id: Id) => void;
  anchor: PopupAnchor;
  rename?: (id: Id) => void;
  navigate: (path: string) => void;
  /** The page in Questions that they are shown on. */
  subpage?: Subpage | undefined;
}

/** Context menu for one or several questions. */
export function questionMenu(
  questions: readonly Question[],
  { open, anchor, rename, navigate, subpage }: QuestionMenuOptions,
): MenuEntry[] {
  const [first] = questions;
  if (!first) return [];
  const ids = questions.map((question) => question.id);
  const single = questions.length === 1;
  const archived = questions.every((question) => question.archivedAt !== null);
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
          openInNewTab(routes.question(first.id)),
          {
            label: 'Open graph',
            icon: Workflow,
            onSelect: () => navigate(routes.explore(first.id)),
          },
          ...(rename
            ? [
                {
                  label: 'Edit wording',
                  icon: Pencil,
                  shortcut: SHORTCUTS.tableRename.keys,
                  onSelect: () => rename(first.id),
                },
              ]
            : []),
          copyLink(routes.question(first.id)),
          {
            label: 'Version history…',
            icon: History,
            onSelect: () => openHistory({ collection: 'questions', id: first.id }),
          },
          saveAsTemplate(first.answerDocumentId, anchor, navigate),
          { type: 'separator' },
        ] satisfies MenuEntry[])
      : ([{ type: 'label', label: plural(questions.length, 'question') }] satisfies MenuEntry[])),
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
      type: 'submenu',
      label: 'Confidence',
      icon: SignalHigh,
      items: confidenceEntries(ids, single ? first.confidence : undefined),
    },
    {
      label: single ? 'Topics…' : 'Add topics…',
      icon: Tags,
      onSelect: () => questionActions.chooseTopics(anchor, ids),
    },
    choosePagesEntry('questions', ids, anchor),
    {
      label: single ? 'Related knowledge…' : 'Add related knowledge…',
      icon: Lightbulb,
      onSelect: () => questionActions.chooseConcepts(anchor, ids),
    },
    { type: 'separator' },
    ...takeOffEntries(ids, subpage),
    archived
      ? {
          label: 'Restore',
          icon: ArchiveRestore,
          onSelect: () => questionActions.setArchived(ids, false),
        }
      : {
          label: 'Archive',
          icon: Archive,
          onSelect: () => questionActions.setArchived(ids, true),
        },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () => questionActions.remove(ids),
    },
  ];
}
