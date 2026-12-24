import { Archive, ArchiveRestore, BookOpen, CopyPlus, Plus, Tags, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { selectAdjacency, useEntities } from '@/data';
import { filterConcepts, type Concept, type Id } from '@/domain';
import { useTableView, ViewOptions, ViewTabs } from '@/features/table-views';
import { setPeekList, usePeek } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { plural } from '@/shared/lib/format';
import { live } from '@/shared/lib/live';
import { Button } from '@/shared/ui/Button';
import { arrangeRows, DataTable } from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import { SelectionBar } from '@/shared/ui/SelectionBar';
import { openBoardPicker } from './board-picker';
import { conceptActions, conceptMenu } from './concept-actions';
import { conceptTableView, useConceptColumns, useConceptGroupings } from './concept-table';
import { ConceptFilters } from './ConceptFilters';
import { openNewConcept } from './new-concept';

const NO_SELECTION: ReadonlySet<Id> = new Set();

export function KnowledgePage() {
  useDocumentTitle('Knowledge');
  const navigate = useNavigate();
  const { target, open } = usePeek();
  const concepts = useEntities((state) => state.concepts);
  const adjacency = useEntities(selectAdjacency);
  const view = useTableView(conceptTableView);
  const { filter, layout, setFilter, setLayout } = view;
  const [selection, setSelection] = useState(NO_SELECTION);
  const [collapsed, setCollapsed] = useState(NO_SELECTION);
  const [renamingId, setRenamingId] = useState<Id | null>(null);
  const columns = useConceptColumns({ renamingId, onRenamed: () => setRenamingId(null) });
  const groupings = useConceptGroupings();

  const rows = useMemo(
    () => filterConcepts(concepts.values(), filter, (id) => adjacency.has(id)),
    [concepts, filter, adjacency],
  );
  const arranged = arrangeRows(rows, columns, layout, groupings, collapsed);
  const selected = rows.filter((concept) => selection.has(concept.id)).map(({ id }) => id);

  const openConcept = (id: Id) => {
    setPeekList('concept', arranged.orderedIds);
    open({ type: 'concept', id });
  };
  const create = () =>
    openNewConcept({ topicIds: filter.topicIds, open: (id) => open({ type: 'concept', id }) });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewTabs
        view={view}
        allLabel="All concepts"
        actions={
          <>
            <span className="text-xs text-fg-faint">{plural(rows.length, 'concept')}</span>
            <ViewOptions
              columns={columns}
              groupings={groupings}
              layout={live(conceptTableView.store, (state) => state.layout)}
              onLayoutChange={setLayout}
            />
            <Button size="sm" variant="primary" icon={Plus} onClick={create}>
              New concept
            </Button>
          </>
        }
      />
      {selected.length > 0 ? (
        <SelectionBar
          label={plural(selected.length, 'concept')}
          onClear={() => setSelection(NO_SELECTION)}
        >
          <Button
            size="sm"
            onClick={(event) => conceptActions.chooseStatus(event.currentTarget, selected)}
          >
            Status
          </Button>
          <Button
            size="sm"
            onClick={(event) => conceptActions.choosePriority(event.currentTarget, selected)}
          >
            Priority
          </Button>
          <Button
            size="sm"
            icon={Tags}
            onClick={(event) => conceptActions.chooseTopics(event.currentTarget, selected)}
          >
            Add topics
          </Button>
          <Button
            size="sm"
            icon={CopyPlus}
            onClick={(event) => openBoardPicker(event.currentTarget, selected)}
          >
            Add to board
          </Button>
          <Button
            size="sm"
            icon={filter.archived ? ArchiveRestore : Archive}
            onClick={() => conceptActions.setArchived(selected, !filter.archived)}
          >
            {filter.archived ? 'Restore' : 'Archive'}
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => conceptActions.remove(selected)}
          >
            Delete
          </Button>
        </SelectionBar>
      ) : (
        <ConceptFilters
          filter={filter}
          setFilter={setFilter}
          isFiltered={view.isFiltered}
          onClear={view.clearFilter}
        />
      )}
      <DataTable<Concept>
        label="Concepts"
        rows={arranged}
        columns={columns}
        layout={layout}
        onLayoutChange={setLayout}
        openId={target?.type === 'concept' ? target.id : null}
        onOpen={(concept) => openConcept(concept.id)}
        selection={selection}
        onSelectionChange={setSelection}
        onToggleGroup={(key) =>
          setCollapsed((current) => {
            const next = new Set(current);
            if (!next.delete(key)) next.add(key);
            return next;
          })
        }
        getMenu={(menuRows, anchor) =>
          conceptMenu(menuRows, {
            anchor,
            open: openConcept,
            navigate: (path) => void navigate(path),
            addToBoard: (ids) => openBoardPicker(anchor, ids),
            rename: setRenamingId,
          })
        }
        onRowKey={(event, concept, cell) => {
          const ids = [concept.id];
          const actions: Record<string, () => void> = {
            F2: () => setRenamingId(concept.id),
            s: () => conceptActions.chooseStatus(cell('status'), ids, concept.status),
            p: () => conceptActions.choosePriority(cell('priority'), ids, concept.priority),
            t: () => conceptActions.chooseTopics(cell('topics'), ids),
          };
          const action =
            event.ctrlKey || event.metaKey || event.altKey ? undefined : actions[event.key];
          if (!action) return;
          event.preventDefault();
          action();
        }}
        scrollKey="knowledge"
        empty={
          <EmptyState
            icon={BookOpen}
            title={view.isFiltered ? 'No concept matches these filters' : 'No concepts yet'}
            description={
              view.isFiltered ? undefined : 'Create the first one; a name is enough to start.'
            }
            action={
              view.isFiltered ? (
                <Button onClick={view.clearFilter}>Clear filters</Button>
              ) : (
                <Button variant="primary" icon={Plus} onClick={create}>
                  New concept
                </Button>
              )
            }
            className="py-20"
          />
        }
      />
    </div>
  );
}
