import { ArrowLeftToLine, Trash2 } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { useTableView, type TableViewStore, type AnyFilter } from './use-table-view';

interface ViewListProps {
  source: TableViewStore<AnyFilter>;
  onClose: () => void;
}

/** Every view of a table, to find one by its name and to tidy up. Shown in a popover. */
export function ViewList({ source, onClose }: ViewListProps) {
  const { views, activeViewId, selectView, renameView, moveView, deleteView, canDelete } =
    useTableView(source);
  return (
    <OptionPicker
      label="Views"
      placeholder="Find a view…"
      multiple={false}
      options={views.map(({ id, name }) => ({ value: id, label: name }))}
      value={[activeViewId]}
      onChange={([id]) => id && selectView(id)}
      onDone={onClose}
      renderEditor={(id, onDone) => (
        <OptionEditor
          label="View name"
          name={views.find((view) => view.id === id)?.name ?? ''}
          onRename={(name) => renameView(id, name)}
          onDone={onDone}
          backLabel="Back to all views"
        >
          <div className="flex flex-col border-t border-line p-1">
            <Button
              variant="ghost"
              icon={ArrowLeftToLine}
              disabled={views[0]?.id === id}
              onClick={() => {
                moveView(id, null);
                onDone();
              }}
              className="justify-start px-2"
            >
              Move to the front
            </Button>
            <Button
              variant="ghost"
              icon={Trash2}
              disabled={!canDelete}
              onClick={() => {
                deleteView(id);
                onDone();
              }}
              className="justify-start px-2 text-danger hover:text-danger"
            >
              Delete view
            </Button>
          </div>
        </OptionEditor>
      )}
    />
  );
}
