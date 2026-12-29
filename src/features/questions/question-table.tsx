import { ListPlus } from 'lucide-react';
import { setNewRecordDefaults, useEntities, useNewRecordDefaults } from '@/data';
import { confidenceLabel, type Question, type QuestionView } from '@/domain';
import {
  dateColumns,
  PRIORITY_CHOICES,
  PriorityBadge,
  STATUS_CHOICES,
  StatusBadge,
} from '@/features/knowledge';
import { createTableViewStore, storeForEach } from '@/features/table-views';
import { useSubpageColumn, useSubpageGrouping } from '@/features/subpages';
import { topicDefaultEntry, TopicTags, useTopicGrouping } from '@/features/topics';
import { PeekLink } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { choiceEntries, choiceGroup, compareChoices } from '@/shared/ui/choices';
import { CELL_TEXT, type DataTableColumn, type TableGrouping } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { Tag } from '@/shared/ui/Tag';
import { RATING_CHOICES } from './labels';
import { questionActions } from './question-actions';
import { openNoteEditor } from './QuestionNote';

export const questionTableView = createTableViewStore<QuestionView>('questions');

/** The questions of one topic, on its page. */
export const topicQuestionTableView = createTableViewStore<QuestionView>('questions', {
  name: 'topic-questions',
  layout: {
    sorting: [{ id: 'confidence', desc: false }],
    hiddenColumns: ['topics', 'subpages', 'reviews', 'created', 'updated'],
  },
});

/** The questions on a page in Questions. */
export const subpageQuestionTableView = storeForEach((subpageId) =>
  createTableViewStore<QuestionView>('questions', { subpageId }),
);

const date = (iso: string | null) =>
  iso ? (
    <RelativeTime at={iso} className="text-fg-muted" />
  ) : (
    <span className="text-fg-faint">Never</span>
  );

interface ColumnOptions {
  /** One place in the table, because the same row can be in several groups. */
  renamingKey: string | null;
  onRenamed: () => void;
}

export function useQuestionColumns({
  renamingKey,
  onRenamed,
}: ColumnOptions): DataTableColumn<Question>[] {
  const topics = useEntities((state) => state.topics);
  const concepts = useEntities((state) => state.concepts);
  const subpageColumn = useSubpageColumn<Question>('questions');
  const topicNames = (question: Question) =>
    question.topicIds.map((id) => topics.get(id)?.name ?? '').join(', ');
  const conceptTitles = (question: Question) =>
    question.conceptIds.flatMap((id) => concepts.get(id)?.title ?? []).join(', ');

  return [
    {
      id: 'title',
      header: 'Question',
      width: 330,
      minWidth: 200,
      grow: true,
      hideable: false,
      text: ({ title }) => title,
      compare: (a, b) => a.title.localeCompare(b.title),
      render: (question, key) =>
        key === renamingKey ? (
          <InlineEdit
            label="Question"
            value={question.title}
            required
            autoFocus
            onCommit={(title) => questionActions.update([question.id], { title }, 'Edit question')}
            onDone={onRenamed}
          />
        ) : (
          <>
            <PeekLink
              item={{ type: 'question', id: question.id }}
              title={question.title}
              className={cn(CELL_TEXT, 'font-medium')}
            >
              {question.title}
            </PeekLink>
            {!question.answerDocumentId && <Tag tone="gray">No answer</Tag>}
          </>
        ),
    },
    {
      id: 'topics',
      header: 'Topics',
      width: 190,
      compare: (a, b) => topicNames(a).localeCompare(topicNames(b)),
      render: (question) => <TopicTags ids={question.topicIds} />,
      edit: (question, anchor) => questionActions.chooseTopics(anchor, [question.id]),
      defaultEntry: (anchor) => topicDefaultEntry('questions', anchor),
    },
    ...subpageColumn,
    {
      id: 'concepts',
      header: 'Related knowledge',
      width: 240,
      render: (question) => (
        <span className="truncate text-fg-muted">{conceptTitles(question)}</span>
      ),
      edit: (question, anchor) => questionActions.chooseConcepts(anchor, [question.id]),
    },
    {
      id: 'status',
      header: 'Status',
      width: 84,
      compare: (a, b) => compareChoices(STATUS_CHOICES, a.status, b.status),
      render: (question) => <StatusBadge status={question.status} />,
      edit: (question, anchor) =>
        questionActions.chooseStatus(anchor, [question.id], question.status),
      defaultEntry: () => ({
        type: 'submenu',
        label: 'Default for new questions',
        icon: ListPlus,
        items: choiceEntries(
          STATUS_CHOICES,
          useNewRecordDefaults.getState().questions.status,
          (status) => setNewRecordDefaults('questions', { status }),
        ),
      }),
    },
    {
      id: 'priority',
      header: 'Priority',
      width: 98,
      compare: (a, b) => compareChoices(PRIORITY_CHOICES, a.priority, b.priority),
      render: (question) => <PriorityBadge priority={question.priority} />,
      edit: (question, anchor) =>
        questionActions.choosePriority(anchor, [question.id], question.priority),
      defaultEntry: () => ({
        type: 'submenu',
        label: 'Default for new questions',
        icon: ListPlus,
        items: choiceEntries(
          PRIORITY_CHOICES,
          useNewRecordDefaults.getState().questions.priority,
          (priority) => setNewRecordDefaults('questions', { priority }),
        ),
      }),
    },
    {
      id: 'confidence',
      header: 'Confidence',
      width: 104,
      compare: (a, b) => (a.confidence ?? 0) - (b.confidence ?? 0),
      render: (question) => (
        <LevelMeter level={question.confidence} label={confidenceLabel(question.confidence)} />
      ),
      edit: (question, anchor) =>
        questionActions.chooseConfidence(anchor, [question.id], question.confidence),
      defaultEntry: () => ({
        type: 'submenu',
        label: 'Default for new questions',
        icon: ListPlus,
        items: choiceEntries(
          RATING_CHOICES,
          useNewRecordDefaults.getState().questions.confidence ?? 0,
          (value) => setNewRecordDefaults('questions', { confidence: value === 0 ? null : value }),
        ),
      }),
    },
    {
      id: 'note',
      header: 'Note',
      width: 160,
      text: ({ note }) => note,
      render: ({ note }) => (
        <span title={note} className={cn(CELL_TEXT, 'text-fg-muted')}>
          {note}
        </span>
      ),
      edit: (question, anchor) => openNoteEditor(anchor, question.id),
    },
    {
      id: 'reviewed',
      header: 'Reviewed',
      width: 96,
      // Never reviewed counts as the longest ago.
      compare: (a, b) => (a.lastReviewedAt ?? '').localeCompare(b.lastReviewedAt ?? ''),
      render: (question) => date(question.lastReviewedAt),
    },
    {
      id: 'reviews',
      header: 'Reviews',
      width: 78,
      align: 'end',
      descendingFirst: true,
      compare: (a, b) => a.reviewCount - b.reviewCount,
      render: (question) =>
        question.reviewCount > 0 ? question.reviewCount : <span className="text-fg-faint">–</span>,
    },
    ...dateColumns<Question>('questions'),
  ];
}

export function useQuestionGroupings(): TableGrouping<Question>[] {
  const byTopic = useTopicGrouping<Question>();
  const bySubpage = useSubpageGrouping<Question>();
  return [
    byTopic,
    bySubpage,
    {
      id: 'status',
      label: 'Status',
      getGroups: ({ status }) => [choiceGroup(STATUS_CHOICES, status)],
    },
    {
      id: 'confidence',
      label: 'Confidence',
      getGroups: ({ confidence }) => [choiceGroup(RATING_CHOICES, confidence ?? 0)],
    },
    {
      id: 'priority',
      label: 'Priority',
      getGroups: ({ priority }) => [choiceGroup(PRIORITY_CHOICES, priority)],
    },
  ];
}
