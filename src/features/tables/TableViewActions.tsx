import type { NewConceptGiven } from '@/features/concepts';
import { PluggedPart } from '@/shared/ui/PluggedPart';
import { NewButton } from './NewButton';
import { TABLE_ACTIONS, type ShownTableView } from './table-actions';

/** What can be done with a table view as a whole, and “+ New”. */
export const TableViewActions = ({
  view,
  given,
}: {
  view: ShownTableView;
  given: NewConceptGiven;
}) => (
  <>
    {TABLE_ACTIONS.all().map(({ id, Button }) => (
      <PluggedPart key={id}>
        <Button view={view} />
      </PluggedPart>
    ))}
    <NewButton given={given} />
  </>
);
