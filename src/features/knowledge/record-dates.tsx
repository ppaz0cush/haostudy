import { CalendarPlus, Clock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { transact, undoHandle, useEntities } from '@/data';
import {
  findDatesProblem,
  setDates,
  type DatedCollection,
  type DatesProblem,
  type EditableTimestamps,
  type Id,
  type Timestamps,
} from '@/domain';
import { formatDateTime, formatRelative } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import type { DataTableColumn } from '@/shared/ui/data-table';
import { Input } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { Property, ValueButton } from '@/shared/ui/Property';
import { toast } from '@/shared/ui/toast';

type DateField = keyof Timestamps;
type DatedRecord = EditableTimestamps & { id: Id };

const PROBLEMS: Record<DatesProblem, string> = {
  invalid: 'Choose a date and a time.',
  future: 'This date is in the future.',
  reversed: 'It cannot be modified before it was created.',
};

/** Lets the user correct when something was created and modified. */
export function openDatesEditor(
  anchor: PopupAnchor,
  collection: DatedCollection,
  id: Id,
  field: DateField = 'createdAt',
): void {
  openPopover(anchor, (close) => (
    <DatesEditor collection={collection} id={id} field={field} onDone={close} />
  ));
}

/** The browser's date field works with local time and without a time zone. */
const toField = (iso: string): string => {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromField = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

interface DatesEditorProps {
  collection: DatedCollection;
  id: Id;
  field: DateField;
  onDone: () => void;
}

function DatesEditor({ collection, id, field, onDone }: DatesEditorProps) {
  const record: DatedRecord | undefined = useEntities((state) => state[collection].get(id));
  const [edited, setEdited] = useState<Partial<Record<DateField, string>>>({});
  if (!record) return null;

  // An untouched date keeps its seconds, which the field cannot show.
  const patch: Partial<Timestamps> = {};
  for (const key of ['createdAt', 'updatedAt'] as const) {
    const value = edited[key];
    if (value !== undefined && value !== toField(record[key])) patch[key] = fromField(value);
  }
  const problem = findDatesProblem(record, patch);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    if (Object.keys(patch).length > 0) {
      transact({ label: 'Change dates', restoresDates: true }, (tx) =>
        setDates(tx, collection, id, patch),
      );
      toast({ title: 'Changed the dates', action: { label: 'Undo', onClick: undoHandle() } });
    }
    onDone();
  };
  const input = (key: DateField, label: string) => (
    <label className="grid grid-cols-[4.5rem_1fr] items-center">
      <span className="text-fg-muted">{label}</span>
      <Input
        type="datetime-local"
        autoFocus={key === field}
        max={toField(new Date().toISOString())}
        value={edited[key] ?? toField(record[key])}
        onChange={(event) => setEdited({ ...edited, [key]: event.target.value })}
      />
    </label>
  );

  return (
    <form noValidate onSubmit={save} className="flex w-76 flex-col gap-2 p-3">
      {input('createdAt', 'Created')}
      {input('updatedAt', 'Modified')}
      <div className="flex min-h-7 items-center justify-between gap-3">
        <p role="status" className={problem ? 'text-xs text-danger' : 'text-xs text-fg-faint'}>
          {problem ? PROBLEMS[problem] : 'The next edit updates “Modified” again.'}
        </p>
        <Button type="submit" variant="primary" size="sm" disabled={problem !== null}>
          Save
        </Button>
      </div>
    </form>
  );
}

const FIELDS = [
  { id: 'updated', field: 'updatedAt', label: 'Modified', icon: Clock },
  { id: 'created', field: 'createdAt', label: 'Created', icon: CalendarPlus },
] as const;

/** The columns "Modified" and "Created" of a table. */
export const dateColumns = <T extends DatedRecord>(
  collection: DatedCollection,
): DataTableColumn<T>[] =>
  FIELDS.map(({ id, field, label }) => ({
    id,
    header: label,
    width: 96,
    descendingFirst: true,
    compare: (a, b) => a[field].localeCompare(b[field]),
    render: (record) => (
      <span title={formatDateTime(record[field])} className="text-fg-muted">
        {formatRelative(record[field])}
      </span>
    ),
    edit: (record, anchor) => openDatesEditor(anchor, collection, record.id, field),
  }));

/** The same dates among the properties of an item. */
export function DateProperties({
  collection,
  record,
}: {
  collection: DatedCollection;
  record: DatedRecord;
}) {
  return FIELDS.map(({ id, field, label, icon }) => (
    <Property key={id} icon={icon} label={label}>
      <ValueButton
        label={label}
        onOpen={(anchor) => openDatesEditor(anchor, collection, record.id, field)}
        className="text-fg-muted"
      >
        <span title={formatDateTime(record[field])}>{formatRelative(record[field])}</span>
      </ValueButton>
    </Property>
  ));
}
