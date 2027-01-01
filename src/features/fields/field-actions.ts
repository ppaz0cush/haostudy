import { transact, undoHandle, useEntities } from '@/data';
import {
  COLORS,
  createChoice,
  createField,
  deleteChoice,
  deleteField,
  onOneLine,
  reorder,
  TYPE_FIELD_ID,
  updateChoice,
  updateField,
  type Choice,
  type ColorName,
  type Field,
  type Id,
} from '@/domain';
import { toast } from '@/shared/ui/toast';

const kindOf = (fieldId: Id): string => (fieldId === TYPE_FIELD_ID ? 'type' : 'choice');

/** The next one of the palette, so that neighbors differ. Gray is for what nobody has given a color. */
export const nextColor = (count: number): ColorName => COLORS[(count % (COLORS.length - 1)) + 1]!;

/** Changes to the fields that the user has made, their choices, and the types, with their wording and undo. */
export const fieldActions = {
  /** `shownIn` is the table view in which he makes it: it gets a column there, and nowhere else. */
  create: (draft: Pick<Field, 'name' | 'holds' | 'isMultiple'>, shownIn?: Id): Field =>
    transact({ label: `Create field “${draft.name}”` }, (tx) =>
      createField(tx, draft, { shownIn }),
    ),

  rename: (id: Id, name: string): void =>
    transact({ label: 'Rename field' }, (tx) => updateField(tx, id, { name })),

  remove({ id, name }: Field): void {
    transact({ label: `Delete field “${name}”` }, (tx) => deleteField(tx, id));
    toast({
      title: `Deleted field “${onOneLine(name)}”`,
      description: 'It is in the trash, with everything that the concepts have in it.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  createChoice(fieldId: Id, name: string): Choice | null {
    const count = [...useEntities.getState().choices.values()].filter(
      (choice) => choice.fieldId === fieldId,
    ).length;
    return transact({ label: `Create ${kindOf(fieldId)} “${name}”` }, (tx) =>
      createChoice(tx, { fieldId, name, color: nextColor(count) }),
    );
  },

  updateChoice({ id, fieldId }: Choice, patch: Partial<Pick<Choice, 'name' | 'color'>>): void {
    const kind = kindOf(fieldId);
    transact(
      {
        label: patch.color ? `Change color of ${kind}` : `Rename ${kind}`,
        // The arrow keys try one color after the other.
        mergeKey: patch.color && `choice-color:${id}`,
      },
      (tx) => updateChoice(tx, id, patch),
    );
  },

  reorderChoices: (fieldId: Id, ids: readonly Id[]): void =>
    transact({ label: `Reorder ${kindOf(fieldId)}s` }, (tx) => reorder(tx, 'choices', ids)),

  removeChoice({ id, fieldId, name }: Choice): void {
    const isType = fieldId === TYPE_FIELD_ID;
    transact({ label: `Delete ${kindOf(fieldId)} “${name}”` }, (tx) => deleteChoice(tx, id));
    toast({
      title: `Deleted ${kindOf(fieldId)} “${onOneLine(name)}”`,
      description: isType
        ? 'It is in the trash. Its concepts were kept, and have no type now.'
        : 'It is in the trash. The concepts that had it were kept.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};
