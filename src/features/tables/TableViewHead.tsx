import { plural } from '@/shared/lib/format';
import { PageHeader } from '@/shared/ui/PageHeader';
import { PluggedPart } from '@/shared/ui/PluggedPart';
import { NewButton } from './NewButton';
import { TABLE_ACTIONS, type ShownTableView } from './table-actions';

/** The name of a table view, and what can be done with it. */
export const TableViewHead = ({ view }: { view: ShownTableView }) => (
  <PageHeader
    title={view.name}
    meta={plural(view.conceptIds.length, 'concept')}
    actions={
      <>
        {TABLE_ACTIONS.all().map(({ id, Button }) => (
          <PluggedPart key={id}>
            <Button view={view} />
          </PluggedPart>
        ))}
        <NewButton given={{}} />
      </>
    }
  />
);
