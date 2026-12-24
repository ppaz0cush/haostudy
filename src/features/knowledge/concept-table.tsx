import { FileText } from 'lucide-react';
import {
  selectAdjacency,
  selectNodesByConcept,
  selectQuestionsByConcept,
  useEntities,
} from '@/data';
import { EMPTY_CONCEPT_FILTER, type Concept, type ConceptView, type Id } from '@/domain';
import { createTableViewStore } from '@/features/table-views';
import { TopicTags } from '@/features/topics';
import { PeekLink } from '@/navigation';
import { formatDateTime, formatRelative } from '@/shared/lib/format';
import type { DataTableColumn, TableGrouping } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { PriorityBadge, StatusBadge } from './badges';
import { conceptActions } from './concept-actions';
import { choiceOf, choiceRank, PRIORITY_CHOICES, STATUS_CHOICES } from './labels';

export const conceptTableView = createTableViewStore<ConceptView>(
  'concepts',
  EMPTY_CONCEPT_FILTER,
  {
    // Not by modification date: rows would jump away while their properties are edited.
    sorting: [{ id: 'title', desc: false }],
    hiddenColumns: ['description', 'created'],
  },
);

/** The concepts of one topic, on its page. */
export const topicConceptTableView = createTableViewStore<ConceptView>(
  'concepts',
  EMPTY_CONCEPT_FILTER,
  {
    sorting: [{ id: 'title', desc: false }],
    hiddenColumns: ['topics', 'created', 'updated'],
  },
  'topic-concepts',
);

const count = (value: number) => (value > 0 ? value : <span className="text-fg-faint">–</span>);

interface ColumnOptions {
  renamingId: Id | null;
  onRenamed: () => void;
}

export function useConceptColumns({
  renamingId,
  onRenamed,
}: ColumnOptions): DataTableColumn<Concept>[] {
  const adjacency = useEntities(selectAdjacency);
  const questions = useEntities(selectQuestionsByConcept);
  const nodes = useEntities(selectNodesByConcept);
  const topics = useEntities((state) => state.topics);

  const connectionCount = ({ id }: Concept) => adjacency.get(id)?.length ?? 0;
  const questionCount = ({ id }: Concept) => questions.get(id)?.length ?? 0;
  const boardCount = ({ id }: Concept) => nodes.get(id)?.length ?? 0;
  const topicNames = (concept: Concept) =>
    concept.topicIds.map((id) => topics.get(id)?.name ?? '').join(', ');

  return [
    {
      id: 'title',
      header: 'Concept',
      width: 280,
      minWidth: 160,
      grow: true,
      hideable: false,
      compare: (a, b) => a.title.localeCompare(b.title),
      render: (concept) =>
        concept.id === renamingId ? (
          <InlineEdit
            label="Title"
            value={concept.title}
            required
            autoFocus
            onCommit={(title) => conceptActions.update([concept.id], { title }, 'Rename concept')}
            onDone={onRenamed}
          />
        ) : (
          <>
            <PeekLink item={{ type: 'concept', id: concept.id }} className="truncate font-medium">
              {concept.title}
            </PeekLink>
            {concept.documentId && (
              <FileText size={12} aria-label="Has a document" className="shrink-0 text-fg-faint" />
            )}
          </>
        ),
    },
    {
      id: 'topics',
      header: 'Topics',
      width: 230,
      compare: (a, b) => topicNames(a).localeCompare(topicNames(b)),
      render: (concept) => <TopicTags ids={concept.topicIds} />,
      edit: (concept, anchor) => conceptActions.chooseTopics(anchor, [concept.id]),
    },
    {
      id: 'status',
      header: 'Status',
      width: 118,
      compare: (a, b) =>
        choiceRank(STATUS_CHOICES, a.status) - choiceRank(STATUS_CHOICES, b.status),
      render: (concept) => <StatusBadge status={concept.status} />,
      edit: (concept, anchor) => conceptActions.chooseStatus(anchor, [concept.id], concept.status),
    },
    {
      id: 'priority',
      header: 'Priority',
      width: 98,
      compare: (a, b) =>
        choiceRank(PRIORITY_CHOICES, a.priority) - choiceRank(PRIORITY_CHOICES, b.priority),
      render: (concept) => <PriorityBadge priority={concept.priority} />,
      edit: (concept, anchor) =>
        conceptActions.choosePriority(anchor, [concept.id], concept.priority),
    },
    {
      id: 'description',
      header: 'Description',
      width: 360,
      render: (concept) => <span className="truncate text-fg-muted">{concept.description}</span>,
    },
    {
      id: 'connections',
      header: 'Links',
      width: 66,
      align: 'end',
      descendingFirst: true,
      compare: (a, b) => connectionCount(a) - connectionCount(b),
      render: (concept) => count(connectionCount(concept)),
    },
    {
      id: 'questions',
      header: 'Questions',
      width: 86,
      align: 'end',
      descendingFirst: true,
      compare: (a, b) => questionCount(a) - questionCount(b),
      render: (concept) => count(questionCount(concept)),
    },
    {
      id: 'boards',
      header: 'Boards',
      width: 72,
      align: 'end',
      descendingFirst: true,
      compare: (a, b) => boardCount(a) - boardCount(b),
      render: (concept) => count(boardCount(concept)),
    },
    {
      id: 'updated',
      header: 'Modified',
      width: 96,
      descendingFirst: true,
      compare: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
      render: (concept) => (
        <span title={formatDateTime(concept.updatedAt)} className="text-fg-muted">
          {formatRelative(concept.updatedAt)}
        </span>
      ),
    },
    {
      id: 'created',
      header: 'Created',
      width: 96,
      descendingFirst: true,
      compare: (a, b) => a.createdAt.localeCompare(b.createdAt),
      render: (concept) => (
        <span title={formatDateTime(concept.createdAt)} className="text-fg-muted">
          {formatRelative(concept.createdAt)}
        </span>
      ),
    },
  ];
}

export function useConceptGroupings(): TableGrouping<Concept>[] {
  const topics = useEntities((state) => state.topics);
  return [
    {
      id: 'topic',
      label: 'Topic',
      getGroups: (concept) => {
        const known = concept.topicIds.flatMap((id) => topics.get(id) ?? []);
        return known.length > 0
          ? known.map((topic) => ({
              key: topic.id,
              label: topic.name,
              tone: topic.color,
              order: topic.order,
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
      id: 'priority',
      label: 'Priority',
      getGroups: ({ priority }) => {
        const { label, tone } = choiceOf(PRIORITY_CHOICES, priority);
        return [{ key: priority, label, tone, order: choiceRank(PRIORITY_CHOICES, priority) }];
      },
    },
  ];
}
