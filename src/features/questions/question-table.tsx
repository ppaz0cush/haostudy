import { useEntities } from '@/data';
import { confidenceLabel, EMPTY_QUESTION_FILTER, type Question, type QuestionView } from '@/domain';
import {
  choiceOf,
  choiceRank,
  dateColumns,
  PRIORITY_CHOICES,
  PriorityBadge,
  STATUS_CHOICES,
  StatusBadge,
} from '@/features/knowledge';
import { createTableViewStore } from '@/features/table-views';
import { TopicTags } from '@/features/topics';
import { PeekLink } from '@/navigation';
import { formatDateTime, formatRelative } from '@/shared/lib/format';
import type { DataTableColumn, TableGrouping } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { Tag } from '@/shared/ui/Tag';
import { RATING_CHOICES } from './labels';
import { questionActions } from './question-actions';
import { openNoteEditor } from './QuestionNote';

export const questionTableView = createTableViewStore<QuestionView>(
  'questions',
  EMPTY_QUESTION_FILTER,
  {
    // Not by modification date: rows would jump away while their properties are edited.
    sorting: [{ id: 'created', desc: true }],
    hiddenColumns: ['concepts', 'reviews', 'updated'],
  },
);

/** The questions of one topic, on its page. */
export const topicQuestionTableView = createTableViewStore<QuestionView>(
  'questions',
  EMPTY_QUESTION_FILTER,
  {
    sorting: [{ id: 'confidence', desc: false }],
    hiddenColumns: ['topics', 'reviews', 'created', 'updated'],
  },
  'topic-questions',
);

const date = (iso: string | null) =>
  iso ? (
    <span title={formatDateTime(iso)} className="text-fg-muted">
      {formatRelative(iso)}
    </span>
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
              className="truncate font-medium"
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
    },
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
      compare: (a, b) =>
        choiceRank(STATUS_CHOICES, a.status) - choiceRank(STATUS_CHOICES, b.status),
      render: (question) => <StatusBadge status={question.status} />,
      edit: (question, anchor) =>
        questionActions.chooseStatus(anchor, [question.id], question.status),
    },
    {
      id: 'priority',
      header: 'Priority',
      width: 98,
      compare: (a, b) =>
        choiceRank(PRIORITY_CHOICES, a.priority) - choiceRank(PRIORITY_CHOICES, b.priority),
      render: (question) => <PriorityBadge priority={question.priority} />,
      edit: (question, anchor) =>
        questionActions.choosePriority(anchor, [question.id], question.priority),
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
    },
    {
      id: 'note',
      header: 'Note',
      width: 160,
      render: ({ note }) => (
        <span title={note} className="truncate text-fg-muted">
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
  const topics = useEntities((state) => state.topics);
  return [
    {
      id: 'topic',
      label: 'Topic',
      getGroups: (question) => {
        const known = question.topicIds.flatMap((id) => topics.get(id) ?? []);
        return known.length > 0
          ? known.map(({ id, name, color, order }) => ({
              key: id,
              label: name,
              tone: color,
              order,
            }))
          : [{ key: 'none', label: 'No topic', order: Number.MAX_SAFE_INTEGER }];
      },
    },
    {
      id: 'status',
      label: 'Status',
      getGroups: ({ status }) => {
        const { label, tone } = choiceOf(STATUS_CHOICES, status);
        return [{ key: status, label, tone, order: choiceRank(STATUS_CHOICES, status) }];
      },
    },
    {
      id: 'confidence',
      label: 'Confidence',
      getGroups: ({ confidence }) => {
        const { label, tone } = choiceOf(RATING_CHOICES, confidence ?? 0);
        return [{ key: String(confidence ?? 0), label, tone, order: confidence ?? 0 }];
      },
    },
    {
      id: 'priority',
      label: 'Priority',
      getGroups: ({ priority }) => {
        const { label, tone } = choiceOf(PRIORITY_CHOICES, priority);
        return [{ key: priority, label, tone, order: choiceRank(PRIORITY_CHOICES, priority) }];
      },
    },
  ];
}
