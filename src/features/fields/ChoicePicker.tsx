import { Trash2 } from 'lucide-react';
import { useEntities } from '@/data';
import { choicesOf, PERMANENT_IDS, TYPE_FIELD_ID, type Id } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { ColorChoice } from './ColorChoice';
import { fieldActions } from './field-actions';

const NOTHING = 'nothing';

interface ChoicePickerProps {
  fieldId: Id;
  value: readonly Id[];
  onChange: (value: Id[]) => void;
  /** Otherwise choosing one replaces the other, and calls `onDone`. */
  isMultiple: boolean;
  /** Offers to take the value away, where there can be none. With several, each is taken away by itself. */
  canBeEmpty?: boolean;
  onDone: () => void;
}

/** Chooses among the values of a field, or among the types. They are made, renamed, recolored and deleted on the way. */
export function ChoicePicker({
  fieldId,
  value,
  onChange,
  isMultiple,
  canBeEmpty = false,
  onDone,
}: ChoicePickerProps) {
  const all = useEntities((state) => state.choices);
  const choices = choicesOf(all.values(), fieldId);
  const noun = fieldId === TYPE_FIELD_ID ? 'type' : 'choice';
  return (
    <OptionPicker
      label={`Choose a ${noun}`}
      placeholder={`Find or create a ${noun}…`}
      options={[
        ...choices.map(({ id, name, color }) => ({ value: id, label: name, tone: color })),
        ...(canBeEmpty && !isMultiple && value.length > 0
          ? [{ value: NOTHING, label: 'Empty', fixed: true }]
          : []),
      ]}
      value={value}
      multiple={isMultiple}
      onChange={(next) => onChange(next.filter((id) => id !== NOTHING))}
      onDone={onDone}
      onCreate={(name) => {
        const choice = fieldActions.createChoice(fieldId, name);
        if (choice) onChange(isMultiple ? [...value, choice.id] : [choice.id]);
      }}
      renderEditor={(id, onBack) => (
        <ChoiceEditor choiceId={id} onDone={onBack} backLabel={`Back to all ${noun}s`} />
      )}
    />
  );
}

/** Renames, recolors or deletes one value of a field, or a type. */
function ChoiceEditor({
  choiceId,
  onDone,
  backLabel,
}: {
  choiceId: Id;
  onDone: () => void;
  backLabel: string;
}) {
  const choice = useEntities((state) => state.choices.get(choiceId));
  if (!choice) return null;
  return (
    <OptionEditor
      label="Name"
      name={choice.name}
      onRename={(name) => fieldActions.updateChoice(choice, { name })}
      onDone={onDone}
      backLabel={backLabel}
    >
      <ColorChoice
        value={choice.color}
        onChange={(color) => fieldActions.updateChoice(choice, { color })}
      />
      <div className="border-t border-line p-1">
        {PERMANENT_IDS.includes(choiceId) ? (
          <p className="px-2 py-1 text-xs text-fg-faint">
            The app needs this type, so it cannot be deleted.
          </p>
        ) : (
          <Button
            variant="ghost"
            icon={Trash2}
            onClick={() => {
              fieldActions.removeChoice(choice);
              onDone();
            }}
            className="w-full justify-start px-2 text-danger hover:text-danger"
          >
            Delete
          </Button>
        )}
      </div>
    </OptionEditor>
  );
}
