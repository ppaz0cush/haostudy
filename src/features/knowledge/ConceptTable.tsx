import { Archive, ArchiveRestore, BookOpen, CopyPlus, Tags, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { selectAdjacency, useEntities } from '@/data';
import { filterConcepts, linksToInherit, type Id, type Subpage } from '@/domain';
import { EMPTY_SUBPAGE, SubpageButtons, subpageActions } from '@/features/subpages';
import { TableWorkspace, useTableView } from '@/features/table-views';
import { usePeek } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { openBoardPicker } from './board-picker';
import { conceptActions, conceptMenu } from './concept-actions';
import {
  conceptTableView,
  subpageConceptTableView,
  topicConceptTableView,
  useConceptColumns,
  useConceptGroupings,
} from './concept-table';
import { ConceptFilters } from './ConceptFilters';
import { openNewConcept } from './new-concept';

interface ConceptTableProps {
  /** Only those of one topic, as part of its page. */
  topicId?: Id;
  /** Only what was put on this page in Knowledge. */
  subpage?: Subpage | undefined;
}

/** All concepts, or some of them. */
export function ConceptTable({ topicId, subpage }: ConceptTableProps) {
  const subpageId = subpage?.id;
  const navigate = useNavigate();
  const { open } = usePeek();
  const concepts = useEntities((state) => state.concepts);
  const adjacency = useEntities(selectAdjacency);
  const view = useTableView(
    topicId
      ? topicConceptTableView
      : subpageId
        ? subpageConceptTableView(subpageId)
        : conceptTableView,
  );
  const { filter } = view;
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const columns = useConceptColumns({ renamingKey, onRenamed: () => setRenamingKey(null) });
  const groupings = useConceptGroupings();

  const rows = useMemo(
    () =>
      filterConcepts(
        subpageId
          ? [...concepts.values()].filter(({ subpageIds }) => subpageIds.includes(subpageId))
          : concepts.values(),
        topicId ? { ...filter, topicIds: [topicId], topicMatch: 'any' } : filter,
        (id) => adjacency.has(id),
      ),
    [concepts, filter, topicId, subpageId, adjacency],
  );
  const openConcept = (id: Id) => open({ type: 'concept', id });

  return (
    <TableWorkspace
      noun="concept"
      icon={BookOpen}
      embedded={topicId !== undefined}
      view={view}
      rows={rows}
      columns={columns}
      groupings={groupings}
      filters={<ConceptFilters view={view} embedded={topicId !== undefined} />}
      onCreate={() =>
        openNewConcept({
          topicIds: topicId
            ? linksToInherit([topicId], 'any', filter.advanced, 'topics')
            : linksToInherit(filter.topicIds, filter.topicMatch, filter.advanced, 'topics'),
          subpageId,
          open: openConcept,
        })
      }
      emptyTitle={subpage && EMPTY_SUBPAGE.title}
      emptyDescription={
        subpage &&
        'Create a concept here, or choose one that exists already. In Knowledge, press A to put a concept on a page, or select several.'
      }
      getMenu={(menuRows, anchor, key) =>
        conceptMenu(menuRows, {
          anchor,
          open: openConcept,
          navigate: (path) => void navigate(path),
          addToBoard: (ids) => openBoardPicker(anchor, ids),
          rename: () => setRenamingKey(key),
          subpage,
        })
      }
      rowKeys={{
        [SHORTCUTS.tableRename.keys]: (_, __, key) => setRenamingKey(key),
        [SHORTCUTS.tableStatus.keys]: ({ id, status }, cell) =>
          conceptActions.chooseStatus(cell('status'), [id], status),
        [SHORTCUTS.tablePriority.keys]: ({ id, priority }, cell) =>
          conceptActions.choosePriority(cell('priority'), [id], priority),
        [SHORTCUTS.tableSubpages.keys]: ({ id }, cell) =>
          subpageActions.choose('concepts', cell('subpages'), [id]),
        [SHORTCUTS.tableTopics.keys]: ({ id }, cell) =>
          conceptActions.chooseTopics(cell('topics'), [id]),
      }}
      renderBulkActions={(ids) => (
        <>
          <Button
            size="sm"
            onClick={(event) => conceptActions.chooseStatus(event.currentTarget, ids)}
          >
            Status
          </Button>
          <Button
            size="sm"
            onClick={(event) => conceptActions.choosePriority(event.currentTarget, ids)}
          >
            Priority
          </Button>
          <Button
            size="sm"
            icon={Tags}
            onClick={(event) => conceptActions.chooseTopics(event.currentTarget, ids)}
          >
            Add topics
          </Button>
          <SubpageButtons scope="concepts" ids={ids} subpage={subpage} />
          <Button
            size="sm"
            icon={CopyPlus}
            onClick={(event) => openBoardPicker(event.currentTarget, ids)}
          >
            Add to board
          </Button>
          <Button
            size="sm"
            icon={filter.archived ? ArchiveRestore : Archive}
            onClick={() => conceptActions.setArchived(ids, !filter.archived)}
          >
            {filter.archived ? 'Restore' : 'Archive'}
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => conceptActions.remove(ids)}
          >
            Delete
          </Button>
        </>
      )}
    />
  );
}
