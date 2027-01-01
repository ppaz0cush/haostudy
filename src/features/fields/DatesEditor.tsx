import { useState, type FormEvent, type ReactNode } from 'react';
import { transact, undoHandle, useConcept, useEntities } from '@/data';
import {
  correctPracticedAt,
  findDatesProblem,
  findPracticedProblem,
  lastResultOf,
  setDates,
  type Id,
  type Timestamps,
} from '@/domain';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

type DateField = keyof Timestamps;

const PROBLEMS = {
  invalid: 'Choose a date and a time.',
  future: 'This date is in the future.',
  reversed: 'It cannot be modified before it was created.',
  overtaken: 'The result before this one is newer.',
} as const;

/** The browser's date field works with local time and without a time zone. */
const toField = (iso: string): string => {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromField = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

const tellChanged = (title: string) =>
  toast({ title, action: { label: 'Undo', onClick: undoHandle() } });

interface EditorProps {
  conceptId: Id;
  onDone: () => void;
}

/** Lets him correct when a concept was made and changed. */
export const openDatesEditor = (
  anchor: PopupAnchor,
  conceptId: Id,
  field: DateField = 'createdAt',
): void =>
  openPopover(anchor, (close) => (
    <DatesEditor conceptId={conceptId} field={field} onDone={close} />
  ));

function DatesEditor({ conceptId, field, onDone }: EditorProps & { field: DateField }) {
  const concept = useConcept(conceptId);
  const [edited, setEdited] = useState<Partial<Record<DateField, string>>>({});
  if (!concept) return null;

  // An untouched date keeps its seconds, which the field cannot show.
  const patch: Partial<Timestamps> = {};
  for (const key of ['createdAt', 'updatedAt'] as const) {
    const value = edited[key];
    if (value !== undefined && value !== toField(concept[key])) patch[key] = fromField(value);
  }
  const input = (key: DateField, label: string) => (
    <DateInput
      label={label}
      autoFocus={key === field}
      value={edited[key] ?? toField(concept[key])}
      onChange={(value) => setEdited({ ...edited, [key]: value })}
    />
  );
  return (
    <DatesForm
      problem={findDatesProblem(concept, patch)}
      hint="The next edit updates “Modified” again."
      onSave={() => {
        if (Object.keys(patch).length > 0) {
          transact({ label: 'Change dates', restoresDates: true }, (tx) =>
            setDates(tx, 'concepts', conceptId, patch),
          );
          tellChanged('Changed the dates');
        }
        onDone();
      }}
    >
      {input('createdAt', 'Created')}
      {input('updatedAt', 'Modified')}
    </DatesForm>
  );
}

/** Lets him correct when he practiced a concept last. It is the date of its last result, so there is nothing to correct before he has practiced it. */
export const openPracticedEditor = (anchor: PopupAnchor, conceptId: Id): void => {
  if (!lastResultOf(useEntities.getState().practiceResults.values(), conceptId)) return;
  openPopover(anchor, (close) => <PracticedEditor conceptId={conceptId} onDone={close} />);
};

function PracticedEditor({ conceptId, onDone }: EditorProps) {
  const results = useEntities((state) => state.practiceResults);
  const last = lastResultOf(results.values(), conceptId);
  const [edited, setEdited] = useState<string | null>(null);
  if (!last) return null;
  const at = edited === null || edited === toField(last.practicedAt) ? null : fromField(edited);
  return (
    <DatesForm
      problem={at === null ? null : findPracticedProblem(results.values(), last, at)}
      hint="The date of the last result."
      onSave={() => {
        if (at !== null) {
          transact({ label: 'Change when it was practiced' }, (tx) =>
            correctPracticedAt(tx, last.id, at),
          );
          tellChanged('Changed when it was practiced');
        }
        onDone();
      }}
    >
      <DateInput
        label="Practiced"
        autoFocus
        value={edited ?? toField(last.practicedAt)}
        onChange={setEdited}
      />
    </DatesForm>
  );
}

const DateInput = ({
  label,
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus: boolean;
}) => {
  const [latest] = useState(() => toField(new Date().toISOString()));
  return (
    <label className="grid grid-cols-[4.5rem_1fr] items-center">
      <span className="text-fg-muted">{label}</span>
      <Input
        type="datetime-local"
        autoFocus={autoFocus}
        max={latest}
        value={value}
        onChange={({ target }) => onChange(target.value)}
      />
    </label>
  );
};

interface DatesFormProps {
  children: ReactNode;
  problem: keyof typeof PROBLEMS | null;
  hint: string;
  onSave: () => void;
}

const DatesForm = ({ children, problem, hint, onSave }: DatesFormProps) => (
  <form
    noValidate
    onSubmit={(event: FormEvent) => {
      event.preventDefault();
      if (!problem) onSave();
    }}
    className="flex w-76 flex-col gap-2 p-3"
  >
    {children}
    <div className="flex min-h-7 items-center justify-between gap-3">
      <p role="status" className={problem ? 'text-xs text-danger' : 'text-xs text-fg-faint'}>
        {problem ? PROBLEMS[problem] : hint}
      </p>
      <Button type="submit" variant="primary" size="sm" disabled={problem !== null}>
        Save
      </Button>
    </div>
  </form>
);
