import { Table2, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useEntities, useUses } from '@/data';
import {
  asksAboutUses,
  filterTable,
  givenInTable,
  sortConcepts,
  type Concept,
  type Id,
} from '@/domain';
import { removeConcepts } from '@/features/concepts';
import { useFacts } from '@/features/fields';
import { routes, setPeekList } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { useTableKeys, type DataTableHandle } from '@/shared/ui/data-table';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { openMenu } from '@/shared/ui/overlays';
import { SelectionBar } from '@/shared/ui/SelectionBar';
import { AddExampleContent } from './AddExampleContent';
import { ColumnsButton } from './ColumnsButton';
import { changeable, factEntries } from './concept-menu';
import { clearFilter, isFiltered, TableFilters } from './filters/TableFilters';
import type { OpenTableView } from './open-view';
import type { ShownTableView } from './table-actions';
import { ConceptTable } from './table/ConceptTable';
import { TableViewActions } from './TableViewActions';
import { useTableContext } from './use-table-context';

const NONE: ReadonlySet<Id> = new Set();

interface TableViewPaneProps {
  view: OpenTableView;
  /** In front of the buttons: the table views of the folder. */
  tabs: ReactNode;
}

/** A table view with everything around it: its actions, its filters, what can be done with a selection, and its concepts. */
export function TableViewPane({ view, tabs }: TableViewPaneProps) {
  const all = useEntities((state) => state.concepts);
  const facts = useFacts();
  const context = useTableContext();
  const { id, filter, layout } = view;
  // Only lines are known before the server has answered, so a concept would look unused that is not.
  const isWaiting = !useUses().isComplete && asksAboutUses(view);
  const concepts = useMemo(
    () =>
      isWaiting
        ? []
        : sortConcepts(filterTable(all.values(), filter, context), layout.sorting, context),
    [all, filter, layout.sorting, context, isWaiting],
  );
  const { defaults } = view;
  const given = useMemo(
    () => givenInTable({ filter, defaults }, context),
    [filter, defaults, context],
  );

  // What is selected in one table view is not selected in the next one.
  const [chosen, setChosen] = useState({ viewId: id, ids: NONE });
  const selection = chosen.viewId === id ? chosen.ids : NONE;
  const select = (ids: ReadonlySet<Id>) => setChosen({ viewId: id, ids });
  /** What is selected, and not hidden by a filter since: nobody should change what he does not see. */
  const selected = concepts.filter((concept: Concept) => selection.has(concept.id));
  const selectedIds = selected.map((concept) => concept.id);

  const forAll = changeable(facts, selected.length);
  const ownFacts = forAll.filter(({ own }) => own);
  const table = useRef<DataTableHandle>(null);
  const goToTable = useTableKeys(table);

  const shown: ShownTableView = {
    id,
    name: view.name,
    conceptIds: concepts.map((concept) => concept.id),
    practiceOrder: view.practiceOrder,
    setPracticeOrder: (practiceOrder) => view.change('Change order of practice', { practiceOrder }),
  };

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="relative flex shrink-0 items-center border-b border-line px-3 @max-md:flex-wrap">
        {tabs}
        <div className="flex shrink-0 items-center gap-1.5 pl-3 @max-md:shrink @max-md:flex-wrap @max-md:py-1.5 @max-md:pl-0">
          <ColumnsButton view={view} />
          <TableViewActions view={shown} given={given} />
        </div>
      </div>
      {selected.length > 0 ? (
        <SelectionBar label={plural(selected.length, 'concept')} onClear={() => select(NONE)}>
          {forAll.map(
            ({ name, label, icon, edit, own }) =>
              !own && (
                <Button
                  key={name}
                  size="sm"
                  icon={icon}
                  onClick={({ currentTarget }) => edit?.(currentTarget, selectedIds)}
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
            onClick={() => removeConcepts(selectedIds)}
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
            {!isWaiting && plural(concepts.length, 'concept')}
          </span>
        </div>
      )}
      {/* Links in cells open the panel themselves, so note the order before they do. */}
      <div
        className="contents"
        onClickCapture={() => setPeekList('concept', shown.conceptIds)}
        onKeyDownCapture={() => setPeekList('concept', shown.conceptIds)}
      >
        <ConceptTable
          key={id}
          handle={table}
          view={view}
          concepts={concepts}
          context={context}
          selection={selection}
          onSelectionChange={select}
          given={given}
          empty={
            isWaiting ? (
              <Loading label="Looking where your concepts are used" className="py-16" />
            ) : isFiltered(view) ? (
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
