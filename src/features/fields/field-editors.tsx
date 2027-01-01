import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useEntities } from '@/data';
import type { Field, FieldHolds, Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { openPopover } from '@/shared/ui/overlays';
import { RadioGroup } from '@/shared/ui/RadioGroup';
import { fieldActions } from './field-actions';
import { FIELD_KINDS } from './field-kinds';

interface Offer {
  id: string;
  label: string;
  holds: FieldHolds;
  isMultiple: boolean;
}

/** What a new field can hold. Whether there can be several choices is decided here as well, because neither changes later. */
const OFFERS: readonly Offer[] = FIELD_KINDS.flatMap(({ holds, label }): Offer[] =>
  holds === 'choices'
    ? [
        { id: 'one', label: 'One choice', holds, isMultiple: false },
        { id: 'several', label: 'Several choices', holds, isMultiple: true },
      ]
    : [{ id: holds, label, holds, isMultiple: false }],
);

interface NewFieldOptions {
  /** The table view that gets a column for it. All others can show it, and do not. */
  shownIn?: Id | undefined;
  onCreated?: (field: Field) => void;
}

/** Asks for the name of a new field and for what it holds. */
export const openNewField = (anchor: PopupAnchor, options: NewFieldOptions = {}): void =>
  openPopover(anchor, (close) => <NewField {...options} onDone={close} />);

export function NewField({
  shownIn,
  onCreated,
  onDone,
}: NewFieldOptions & { onDone: () => void }) {
  const [name, setName] = useState('');
  const [offerId, setOfferId] = useState(OFFERS[0]!.id);
  return (
    <form
      className="flex w-64 flex-col gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const offer = OFFERS.find(({ id }) => id === offerId)!;
        if (!name.trim()) return;
        const { holds, isMultiple } = offer;
        const field = fieldActions.create({ name: name.trim(), holds, isMultiple }, shownIn);
        onDone();
        onCreated?.(field);
      }}
    >
      <LineInput
        aria-label="Name of the field"
        placeholder="Name of the new field"
        autoFocus
        value={name}
        onChange={({ target }) => setName(target.value)}
      />
      <RadioGroup
        label="What it holds"
        value={offerId}
        onValueChange={setOfferId}
        options={OFFERS.map(({ id, label }) => ({ value: id, label }))}
        className="flex flex-col"
        optionClassName={cn(
          'h-7 rounded-md px-2 text-left text-fg-muted hover:bg-hover hover:text-fg',
          'data-checked:bg-active data-checked:font-medium data-checked:text-fg',
        )}
      />
      <Button type="submit" variant="primary" disabled={!name.trim()}>
        Create field
      </Button>
    </form>
  );
}

function FieldName({ fieldId, onDone }: { fieldId: Id; onDone: () => void }) {
  const name = useEntities((state) => state.fields.get(fieldId)?.name);
  return name === undefined ? null : (
    <OptionEditor
      label="Name of the field"
      name={name}
      onRename={(next) => fieldActions.rename(fieldId, next)}
      onDone={onDone}
    />
  );
}

/** What can be done with a field that the user has made, wherever it is shown. */
export const fieldMenu = (field: Field, anchor: PopupAnchor): MenuEntry[] => [
  {
    label: 'Rename field…',
    icon: Pencil,
    onSelect: () =>
      openPopover(anchor, (close) => <FieldName fieldId={field.id} onDone={close} />),
  },
  {
    label: 'Delete field',
    icon: Trash2,
    danger: true,
    onSelect: () => fieldActions.remove(field),
  },
];
