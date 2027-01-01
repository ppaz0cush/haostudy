import { List } from 'lucide-react';
import { useState } from 'react';
import type { Field, Id } from '@/domain';
import { openPopover } from '@/shared/ui/overlays';
import { ChoiceTags } from '../badges';
import { ChoicePicker } from '../ChoicePicker';
import type { FieldKind } from '../field-kinds';

const NONE: readonly Id[] = [];

function Editor({
  field,
  initial,
  onChange,
  onDone,
}: {
  field: Field;
  initial: readonly Id[];
  onChange: (value: readonly Id[] | undefined) => void;
  onDone: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <ChoicePicker
      fieldId={field.id}
      value={value}
      isMultiple={field.isMultiple}
      canBeEmpty
      onChange={(next) => {
        setValue(next);
        onChange(next.length > 0 ? next : undefined);
      }}
      onDone={onDone}
    />
  );
}

export const CHOICES: FieldKind = {
  holds: 'choices',
  label: 'Choices',
  icon: List,
  Value: ({ value }) => <ChoiceTags ids={Array.isArray(value) ? value : NONE} />,
  edit: (anchor, { field, value, onChange }) =>
    openPopover(anchor, (close) => (
      <Editor
        field={field}
        initial={Array.isArray(value) ? value : NONE}
        onChange={onChange}
        onDone={close}
      />
    )),
};
