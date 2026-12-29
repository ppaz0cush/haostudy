import { FileText, ListPlus } from 'lucide-react';
import {
  selectAdjacency,
  selectNodesByConcept,
  selectQuestionsByConcept,
  setNewRecordDefaults,
  useEntities,
  useNewRecordDefaults,
} from '@/data';
import type { Concept, ConceptView } from '@/domain';
import { createTableViewStore, storeForEach } from '@/features/table-views';
import { useSubpageColumn, useSubpageGrouping } from '@/features/subpages';
import { topicDefaultEntry, TopicTags, useTopicGrouping } from '@/features/topics';
import { PeekLink } from '@/navigation';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { choiceEntries, choiceGroup, compareChoices } from '@/shared/ui/choices';
import { CELL_TEXT, type DataTableColumn, type TableGrouping } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { PriorityBadge, StatusBadge } from './badges';
import { conceptActions } from './concept-actions';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';
import { dateColumns } from './record-dates';

export const conceptTableView = createTableViewStore<ConceptView>('concepts');

/** The concepts of one topic, on its page. */
export const topicConceptTableView = createTableViewStore<ConceptView>('concepts', {
  name: 'topic-concepts',
  layout: { hiddenColumns: ['topics', 'subpages', 'created', 'updated'] },
});

/** The concepts on a page in Knowledge. */
export const subpageConceptTableView = storeForEach((subpageId) =>
  createTableViewStore<ConceptView>('concepts', { subpageId }),
);

const count = (value: number) => (value > 0 ? value : <span className="text-fg-faint">–</span>);

interface ColumnOptions {
  /** One place in the table, because the same row can be in several groups. */
  renamingKey: string | null;
  onRenamed: () => void;
}

export function useConceptColumns({
  renamingKey,
  onRenamed,
}: ColumnOptions): DataTableColumn<Concept>[] {
  const adjacency = useEntities(selectAdjacency);
  const questions = useEntities(selectQuestionsByConcept);
  const nodes = useEntities(selectNodesByConcept);
  const topics = useEntities((state) => state.topics);

  const connectionCount = ({ id }: Concept) => adjacency.get(id)?.length ?? 0;
  const questionCount = ({ id }: Concept) => questions.get(id)?.length ?? 0;
  const boardCount = ({ id }: Concept) => nodes.get(id)?.length ?? 0;
  const subpageColumn = useSubpageColumn<Concept>('concepts');
  const topicNames = (concept: Concept) =>
    concept.topicIds.map((id) => topics.get(id)?.name ?? '').join(', ');

  const columns: DataTableColumn<Concept>[] = [
    {
      id: 'title',
      header: 'Concept',
      width: 280,
      minWidth: 160,
      grow: true,
      hideable: false,
      text: ({ title }) => title,
      compare: (a, b) => a.title.localeCompare(b.title),
      render: (concept, key) =>
        key === renamingKey ? (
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
            <PeekLink
              item={{ type: 'concept', id: concept.id }}
              title={concept.title}
              className={cn(CELL_TEXT, 'font-medium')}
            >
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
      defaultEntry: (anchor) => topicDefaultEntry('concepts', anchor),
    },
    ...subpageColumn,
    {
      id: 'status',
      header: 'Status',
      width: 118,
      compare: (a, b) => compareChoices(STATUS_CHOICES, a.status, b.status),
      render: (concept) => <StatusBadge status={concept.status} />,
      edit: (concept, anchor) => conceptActions.chooseStatus(anchor, [concept.id], concept.status),
      defaultEntry: () => ({
        type: 'submenu',
        label: 'Default for new concepts',
        icon: ListPlus,
        items: choiceEntries(
          STATUS_CHOICES,
          useNewRecordDefaults.getState().concepts.status,
          (status) => setNewRecordDefaults('concepts', { status }),
        ),
      }),
    },
    {
      id: 'priority',
      header: 'Priority',
      width: 98,
      compare: (a, b) => compareChoices(PRIORITY_CHOICES, a.priority, b.priority),
      render: (concept) => <PriorityBadge priority={concept.priority} />,
      edit: (concept, anchor) =>
        conceptActions.choosePriority(anchor, [concept.id], concept.priority),
      defaultEntry: () => ({
        type: 'submenu',
        label: 'Default for new concepts',
        icon: ListPlus,
        items: choiceEntries(
          PRIORITY_CHOICES,
          useNewRecordDefaults.getState().concepts.priority,
          (priority) => setNewRecordDefaults('concepts', { priority }),
        ),
      }),
    },
    {
      id: 'description',
      header: 'Description',
      width: 360,
      text: ({ description }) => description,
      render: ({ description }) => (
        <span title={description} className={cn(CELL_TEXT, 'text-fg-muted')}>
          {description}
        </span>
      ),
    },
    {
      id: 'connections',
      header: 'Connections',
      width: 98,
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
    ...dateColumns<Concept>('concepts'),
  ];
  return columns.filter(({ id }) => HAS_QUESTIONS || id !== 'questions');
}

export function useConceptGroupings(): TableGrouping<Concept>[] {
  const byTopic = useTopicGrouping<Concept>();
  const bySubpage = useSubpageGrouping<Concept>();
  return [
    byTopic,
    bySubpage,
    {
      id: 'status',
      label: 'Status',
      getGroups: ({ status }) => [choiceGroup(STATUS_CHOICES, status)],
    },
    {
      id: 'priority',
      label: 'Priority',
      getGroups: ({ priority }) => [choiceGroup(PRIORITY_CHOICES, priority)],
    },
  ];
}
