import { Table2, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useEntities } from '@/data';
import {
  filterTable,
  givenByFilter,
  sortConcepts,
  type Concept,
  type Id,
  type TableFilter,
  type TableContext,
} from '@/domain';
import { removeConcepts, type NewConceptGiven } from '@/features/concepts';
import { useFacts } from '@/features/fields';
import { routes, setPeekList } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { useTableKeys, type DataTableHandle } from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import { openMenu } from '@/shared/ui/overlays';
import { SelectionBar } from '@/shared/ui/SelectionBar';
import { AddExampleContent } from './AddExampleContent';
import { ColumnsButton } from './ColumnsButton';
import { factEntries } from './concept-menu';
import { clearFilter, isFiltered, TableFilters } from './filters/TableFilters';
import { layoutOf } from './layouts';
import type { OpenTableView } from './open-view';
import type { ShownTableView } from './table-actions';
import { TableViewActions } from './TableViewActions';
import { useTableContext } from './use-table-context';

const NONE: ReadonlySet<Id> = new Set();

/** The type is only missing in a concept whose type was deleted, and no filter asks for that. */
const givenTo = (filter: TableFilter, context: TableContext): NewConceptGiven => {
  const { typeId, ...given } = givenByFilter(filter, context);
  return { ...given, ...(typeId && { typeId }) };
};

interface TableViewPaneProps {
  view: OpenTableView;
  /** In front of the buttons: the table views of the folder, or the name of the only one. */
  tabs: ReactNode;
}

/** A table view with everything around it: its actions, its filters, what can be done with a selection, and its concepts as a table or in another way. */
export function TableViewPane({ view, tabs }: TableViewPaneProps) {
  const all = useEntities((state) => state.concepts);
  const facts = useFacts();
  const context = useTableContext();
  const { id, filter, layout } = view;
  const concepts = useMemo(
    () => sortConcepts(filterTable(all.values(), filter, context), layout.sorting, context),
    [all, filter, layout.sorting, context],
  );
  const given = useMemo(() => givenTo(filter, context), [filter, context]);

  // What is selected in one table view is not selected in the next one.
  const [chosen, setChosen] = useState({ viewId: id, ids: NONE });
  const selection = chosen.viewId === id ? chosen.ids : NONE;
  const select = (ids: ReadonlySet<Id>) => setChosen({ viewId: id, ids });
  /** What is selected, and not hidden by a filter since: nobody should change what he does not see. */
  const selected = concepts.filter((concept: Concept) => selection.has(concept.id));
  const selectedIds = selected.map((concept) => concept.id);

  const ownFacts = facts.filter(({ own }) => own);
  const table = useRef<DataTableHandle>(null);
  const goToTable = useTableKeys(table);

  const shown: ShownTableView = {
    id,
    name: view.name,
    conceptIds: concepts.map((concept) => concept.id),
    practiceOrder: view.practiceOrder,
    setPracticeOrder: (practiceOrder) => view.change('Change order of practice', { practiceOrder }),
  };
  const { Content } = layoutOf(layout.display);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="relative flex shrink-0 items-center border-b border-line px-3 @max-md:flex-wrap">
        {tabs}
        <div className="flex shrink-0 items-center gap-1.5 pl-3 @max-md:pb-1.5 @max-md:pl-0">
          <ColumnsButton view={view} />
          <TableViewActions view={shown} given={given} />
        </div>
      </div>
      {selected.length > 0 ? (
        <SelectionBar label={plural(selected.length, 'concept')} onClear={() => select(NONE)}>
          {facts.map(
            ({ name, label, icon, edit, own }) =>
              edit &&
              !own &&
              name !== 'missed' && (
                <Button
                  key={name}
                  size="sm"
                  icon={icon}
                  onClick={({ currentTarget }) => edit(currentTarget, selectedIds)}
                >
                  {label}
                </Button>
              ),
          )}
          {ownFacts.length > 0 && (
            <Button
              size="sm"
              onClick={({ currentTarget }) =>
                openMenu(currentTarget, factEntries(ownFacts, selectedIds, currentTarget))
              }
            >
              My fields
            </Button>
          )}
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => removeConcepts(selected.map(({ id }) => id))}
          >
            Delete
          </Button>
        </SelectionBar>
      ) : (
        <div className="flex shrink-0 items-start gap-3 px-3 py-2">
          <div
            role="group"
            aria-label="Filters"
            className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            onKeyDown={goToTable}
          >
            <TableFilters view={view} context={context} />
          </div>
          <span className="flex h-7 shrink-0 items-center text-xs whitespace-nowrap text-fg-faint @max-2xl:hidden">
            {plural(concepts.length, 'concept')}
          </span>
        </div>
      )}
      {/* Links in cells open the panel themselves, so note the order before they do. */}
      <div
        className="contents"
        onClickCapture={() => setPeekList('concept', shown.conceptIds)}
        onKeyDownCapture={() => setPeekList('concept', shown.conceptIds)}
      >
        <Content
          key={id}
          handle={table}
          view={view}
          concepts={concepts}
          context={context}
          selection={selection}
          onSelectionChange={select}
          given={given}
          empty={
            isFiltered(view) ? (
              <EmptyState
                icon={Table2}
                title="No concept matches these filters"
                action={<Button onClick={() => clearFilter(view)}>Clear filters</Button>}
                className="py-16"
              />
            ) : (
              <EmptyState
                icon={Table2}
                title="There is no concept yet"
                description="Write a name below and press Enter, or use “New”."
                action={
                  <div className="flex flex-col items-center gap-3">
                    <AddExampleContent />
                    <Link
                      to={routes.settings('how-it-works')}
                      className="text-accent hover:underline"
                    >
                      How it works
                    </Link>
                  </div>
                }
                className="py-16"
              />
            )
          }
        />
      </div>
    </div>
  );
}
