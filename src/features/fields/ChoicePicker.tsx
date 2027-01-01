import { Trash2 } from 'lucide-react';
import { useEntities } from '@/data';
import { choicesOf, PERMANENT_IDS, TYPE_FIELD_ID, type Id } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { ColorChoice } from './ColorChoice';
import { fieldActions } from './field-actions';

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
  const picker = (
    <OptionPicker
      label={`Choose a ${noun}`}
      placeholder={`Find or create a ${noun}…`}
      options={choices.map(({ id, name, color }) => ({ value: id, label: name, tone: color }))}
      value={value}
      multiple={isMultiple}
      onChange={onChange}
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
  if (isMultiple || !canBeEmpty) return picker;
  // Not in the list, where whoever makes a choice called “None” would find it first. It is there as well when several concepts have different ones.
  return (
    <div>
      {picker}
      <div className="border-t border-line p-1">
        <Button
          variant="ghost"
          onClick={() => {
            onChange([]);
            onDone();
          }}
          className="w-full justify-start px-2"
        >
          Clear
        </Button>
      </div>
    </div>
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
