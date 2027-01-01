import { Plus, Settings2 } from 'lucide-react';
import { nameOfField } from '@/domain';
import { openNewField, useFacts, type ConceptFact } from '@/features/fields';
import { useLive } from '@/shared/lib/live';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { Segmented, Switch } from '@/shared/ui/controls';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { hideColumn, showColumn, shownColumns, shownInOf } from './columns';
import type { OpenTableView } from './open-view';

/** Which columns a table view shows, and how high its rows are. */
export const ColumnsButton = ({ view }: { view: OpenTableView }) => (
  <Button
    size="sm"
    variant="ghost"
    icon={Settings2}
    title="Columns"
    onClick={({ currentTarget }) => openPopover(currentTarget, () => <Columns view={view} />)}
  >
    {/* Beside the side panel, the names of the table views need the room. */}
    <span className="@max-3xl:sr-only">Columns</span>
  </Button>
);

function Columns({ view }: { view: OpenTableView }) {
  const shown = shownColumns(useLive(view.live));
  const facts = useFacts();
  const density = usePreferences((state) => state.density);
  const order = ({ name }: ConceptFact) => (shown.includes(name) ? shown.indexOf(name) : Infinity);
  // The same numbers stay where they are.
  const ordered = facts.toSorted((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b)));
  return (
    <div className="max-h-(--available-height) w-68 overflow-y-auto p-3">
      <div className="mb-3 grid grid-cols-[5rem_1fr] items-center">
        <span className="text-fg-muted">Rows</span>
        <Segmented
          label="Row height"
          value={density}
          onValueChange={(value) => setPreferences({ density: value })}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
          ]}
        />
      </div>
      <div className="grid grid-cols-[1fr_auto] items-center gap-y-1.5">
        {ordered.map(({ name, label, icon: Icon }) => (
          <div key={name} className="contents">
            <span className="flex min-w-0 items-center gap-2">
              <Icon size={13} aria-hidden className="shrink-0 text-fg-faint" />
              <span title={label} className="truncate">
                {label}
              </span>
            </span>
            <Switch
              label={`Show ${label}`}
              checked={shown.includes(name)}
              onCheckedChange={(isShown) =>
                isShown ? showColumn(view, name) : hideColumn(view, name)
              }
            />
          </div>
        ))}
      </div>
    </div>
  );
}

const askForField = (view: OpenTableView, anchor: PopupAnchor) =>
  openNewField(anchor, {
    shownIn: shownInOf(view),
    onCreated: ({ id }) => view.id ?? showColumn(view, nameOfField(id)),
  });

/** “+” behind the last column: a new field, or one that is not shown. */
export function openMoreColumns(
  view: OpenTableView,
  facts: readonly ConceptFact[],
  anchor: PopupAnchor,
): void {
  const shown = shownColumns(view);
  const hidden = facts.filter(({ name }) => !shown.includes(name));
  const entries: MenuEntry[] = [
    { label: 'New field…', icon: Plus, onSelect: () => askForField(view, anchor) },
  ];
  if (hidden.length > 0) entries.push({ type: 'separator' }, { type: 'label', label: 'Show' });
  for (const { name, label, icon } of hidden) {
    entries.push({ label, icon, onSelect: () => showColumn(view, name) });
  }
  openMenu(anchor, entries);
}
