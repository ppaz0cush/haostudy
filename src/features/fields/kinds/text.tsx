import { Text } from 'lucide-react';
import type { FieldKind } from '../field-kinds';
import { WrittenText } from '../WrittenText';
import { openTextEditor } from '../TextEditor';

export const TEXT: FieldKind = {
  holds: 'text',
  label: 'Text',
  icon: Text,
  Value: ({ value }) => <WrittenText text={String(value)} />,
  edit: (anchor, { field, value, onChange }) =>
    openTextEditor(anchor, {
      label: field.name,
      value: typeof value === 'string' ? value : '',
      onChange: (text) => onChange(text || undefined),
    }),
};
