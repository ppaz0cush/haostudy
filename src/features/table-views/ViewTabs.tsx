import { Pencil, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { Button, IconButton } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { openMenu } from '@/shared/ui/overlays';
import type { TableView } from './use-table-view';

interface ViewTabsProps {
  view: Pick<
    TableView<unknown>,
    | 'views'
    | 'activeViewId'
    | 'isModified'
    | 'selectView'
    | 'saveAs'
    | 'updateView'
    | 'renameView'
    | 'deleteView'
  >;
  allLabel: string;
  actions?: ReactNode;
}

const TAB =
  'text-fg-muted hover:text-fg -mb-px flex h-9 items-center gap-1.5 border-b-2 border-transparent px-2 font-medium whitespace-nowrap outline-offset-[-3px]';

/** Saved views as tabs, with ways to keep or discard changes to the current one. */
export function ViewTabs({ view, allLabel, actions }: ViewTabsProps) {
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);
  const { views, activeViewId, isModified } = view;

  const submitName = () => {
    const name = naming?.name.trim();
    if (naming && name) {
      if (naming.id) view.renameView(naming.id, name);
      else view.saveAs(name);
    }
    setNaming(null);
  };

  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-line px-3">
      <div
        role="tablist"
        aria-label="Views"
        className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
      >
        {[{ id: null, name: allLabel }, ...views].map(({ id, name }) =>
          naming && naming.id === id && id ? (
            <NameField
              key={id}
              value={naming.name}
              onChange={(next) => setNaming({ id, name: next })}
              onSubmit={submitName}
              onCancel={() => setNaming(null)}
            />
          ) : (
            <button
              key={id ?? 'all'}
              type="button"
              role="tab"
              aria-selected={id === activeViewId}
              onClick={() => view.selectView(id)}
              onContextMenu={(event) => {
                if (!id) return;
                event.preventDefault();
                openMenu({ x: event.clientX, y: event.clientY }, [
                  { label: 'Rename view', icon: Pencil, onSelect: () => setNaming({ id, name }) },
                  {
                    label: 'Delete view',
                    icon: Trash2,
                    danger: true,
                    onSelect: () => view.deleteView(id),
                  },
                ]);
              }}
              className={cn(TAB, id === activeViewId && 'border-accent text-fg')}
            >
              {name}
              {id === activeViewId && isModified && (
                <span
                  title="Changed since it was saved"
                  className="size-1.5 rounded-full bg-accent"
                />
              )}
            </button>
          ),
        )}
      </div>
      {naming && naming.id === null ? (
        <NameField
          value={naming.name}
          onChange={(name) => setNaming({ id: null, name })}
          onSubmit={submitName}
          onCancel={() => setNaming(null)}
        />
      ) : (
        <IconButton
          icon={Plus}
          size="sm"
          label="Save current filters as a new view"
          onClick={() => setNaming({ id: null, name: '' })}
        />
      )}
      {isModified && !naming && (
        <>
          {activeViewId && (
            <Button size="sm" variant="ghost" icon={RefreshCw} onClick={view.updateView}>
              Update view
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={RotateCcw}
            onClick={() => view.selectView(activeViewId)}
          >
            Reset
          </Button>
        </>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-3">{actions}</div>
    </div>
  );
}

function NameField({
  value,
  onChange,
  onSubmit,
  onCancel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <Input
      aria-label="View name"
      placeholder="View name"
      autoFocus
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onSubmit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onSubmit();
        if (event.key === 'Escape') onCancel();
      }}
      className="h-6.5 w-36"
    />
  );
}
