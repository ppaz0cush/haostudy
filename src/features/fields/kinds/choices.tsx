import { List } from 'lucide-react';
import type { Field, FieldValue, Id } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import { openPopover } from '@/shared/ui/overlays';
import { ChoiceTags } from '../badges';
import { ChoicePicker } from '../ChoicePicker';
import type { FieldKind } from '../field-kinds';

const NONE: readonly Id[] = [];
const idsIn = (value: FieldValue | undefined): readonly Id[] =>
  Array.isArray(value) ? (value as readonly Id[]) : NONE;

interface EditorProps {
  field: Field;
  value: Live<FieldValue | undefined>;
  onChange: (value: FieldValue | undefined) => void;
  onDone: () => void;
}

const Editor = ({ field, value, onChange, onDone }: EditorProps) => (
  <ChoicePicker
    fieldId={field.id}
    value={idsIn(useLive(value))}
    isMultiple={field.isMultiple}
    canBeEmpty
    onChange={(next) => onChange(next.length > 0 ? next : undefined)}
    onDone={onDone}
  />
);

export const CHOICES: FieldKind = {
  holds: 'choices',
  label: 'Choices',
  icon: List,
  Value: ({ value }) => <ChoiceTags ids={idsIn(value)} />,
  edit: (anchor, given) => openPopover(anchor, (close) => <Editor {...given} onDone={close} />),
};
