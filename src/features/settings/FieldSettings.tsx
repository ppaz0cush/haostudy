import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { transact, useEntities } from '@/data';
import {
  choicesOf,
  moveBy,
  PERMANENT_IDS,
  reorder,
  TYPE_FIELD_ID,
  type Choice,
  type Field,
  type Id,
} from '@/domain';
import { fieldActions, fieldKindOf, openNewField } from '@/features/fields';
import { useRowDrag } from '@/shared/hooks/use-row-drag';
import { Button } from '@/shared/ui/Button';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { NamedRow } from './NamedRow';

const moves = (
  collection: 'fields' | 'choices',
  ids: readonly Id[],
  id: Id,
  label: string,
): MenuEntry[] =>
  [
    { label: 'Move up', icon: ArrowUp, disabled: ids[0] === id, by: -1 },
    { label: 'Move down', icon: ArrowDown, disabled: ids.at(-1) === id, by: 1 },
  ].map(({ by, ...entry }) => ({
    ...entry,
    onSelect: () => transact({ label }, (tx) => reorder(tx, collection, moveBy(ids, id, by))),
  }));

/** The choices of a field, or the types. Those that the app needs can be renamed, and stay. */
function Choices({ fieldId, level = 0 }: { fieldId: Id; level?: number }) {
  const choices = choicesOf(
    useEntities((state) => state.choices).values(),
    fieldId,
  );
  const ids = choices.map(({ id }) => id);
  const kind = fieldId === TYPE_FIELD_ID ? 'type' : 'choice';
  const drag = useRowDrag(ids, (next) => fieldActions.reorderChoices(fieldId, next));
  const row = (choice: Choice) => (
    <NamedRow
      key={choice.id}
      id={choice.id}
      drag={drag}
      kind={kind}
      name={choice.name}
      onRename={(name) => fieldActions.updateChoice(choice, { name })}
      color={choice.color}
      onColor={(color) => fieldActions.updateChoice(choice, { color })}
      level={level}
      menu={() => [
        ...moves('choices', ids, choice.id, `Reorder ${kind}s`),
        { type: 'separator' },
        {
          label: `Delete ${kind}`,
          icon: Trash2,
          danger: true,
          disabled: PERMANENT_IDS.includes(choice.id),
          ...(PERMANENT_IDS.includes(choice.id) && { hint: 'always needed' }),
          onSelect: () => fieldActions.removeChoice(choice),
        },
      ]}
    />
  );
  return (
    <>
      <ul>{choices.map(row)}</ul>
      <Button
        icon={Plus}
        size="sm"
        variant="ghost"
        className="mt-1"
        style={{ marginLeft: `${level * 1.5}rem` }}
        onClick={() => fieldActions.createChoice(fieldId, `New ${kind}`)}
      >
        Add {kind}
      </Button>
    </>
  );
}

const describe = ({ holds, isMultiple }: Field): string | undefined =>
  holds === 'choices'
    ? isMultiple
      ? 'Several choices'
      : 'One choice'
    : fieldKindOf(holds)?.label;

/** The types, and what the user wants to note about every concept. */
export function FieldSettings() {
  const fields = [...useEntities((state) => state.fields).values()]
    .filter(({ id }) => id !== TYPE_FIELD_ID)
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const ids = fields.map(({ id }) => id);
  const drag = useRowDrag(ids, (next) =>
    transact({ label: 'Reorder fields' }, (tx) => reorder(tx, 'fields', next)),
  );
  return (
    <>
      <SettingGroup title="Types" description="What a concept is. Each has one, or none.">
        <Choices fieldId={TYPE_FIELD_ID} />
      </SettingGroup>
      <SettingGroup
        title="Your fields"
        description="Everything else that you want to note about concepts. Every table view can show them, filter and sort by them."
      >
        {fields.map((field) => (
          <div key={field.id} className="mb-3">
            <ul>
              <NamedRow
                id={field.id}
                drag={drag}
                kind="field"
                name={field.name}
                onRename={(name) => fieldActions.rename(field.id, name)}
                menu={() => [
                  ...moves('fields', ids, field.id, 'Reorder fields'),
                  { type: 'separator' },
                  {
                    label: 'Delete field',
                    icon: Trash2,
                    danger: true,
                    onSelect: () => fieldActions.remove(field),
                  },
                ]}
              >
                {describe(field)}
              </NamedRow>
            </ul>
            {field.holds === 'choices' && <Choices fieldId={field.id} level={1} />}
          </div>
        ))}
        <Button
          icon={Plus}
          className="mt-3"
          onClick={(event) => openNewField(event.currentTarget)}
        >
          Add field
        </Button>
      </SettingGroup>
    </>
  );
}
