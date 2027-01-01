import { Calendar } from 'lucide-react';
import { formatDay } from '@/shared/lib/format';
import type { FieldKind } from '../field-kinds';
import { openValueInput } from '../ValueInput';

export const DATE: FieldKind = {
  holds: 'date',
  label: 'Date',
  icon: Calendar,
  Value: ({ value }) => <span className="truncate tabular-nums">{formatDay(String(value))}</span>,
  edit: (anchor, { field, value, onChange }) =>
    openValueInput(anchor, {
      type: 'date',
      label: field.name,
      value: String(value.get() ?? ''),
      onChange: (day) => onChange(day || undefined),
    }),
};
