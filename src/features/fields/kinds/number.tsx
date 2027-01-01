import { Hash } from 'lucide-react';
import type { FieldKind } from '../field-kinds';
import { openValueInput } from '../ValueInput';

export const NUMBER: FieldKind = {
  holds: 'number',
  label: 'Number',
  icon: Hash,
  Value: ({ value }) => (
    <span className="truncate tabular-nums">
      {Number(value).toLocaleString('en', { maximumFractionDigits: 20 })}
    </span>
  ),
  edit: (anchor, { field, value, onChange }) =>
    openValueInput(anchor, {
      type: 'number',
      label: field.name,
      value: value === undefined ? '' : String(value),
      onChange: (text) => onChange(text === '' ? undefined : Number(text)),
    }),
};
