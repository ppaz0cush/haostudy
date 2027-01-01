import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type { Field, FieldHolds, FieldValue } from '@/domain';
import type { Live } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { CHOICES } from './kinds/choices';
import { DATE } from './kinds/date';
import { NUMBER } from './kinds/number';
import { TEXT } from './kinds/text';

export interface ValueProps {
  field: Field;
  value: FieldValue;
}

/** One of the things that a field can hold, as the user sees it. What can be asked of it in a filter, and how it sorts, is in the domain. */
export interface FieldKind {
  holds: FieldHolds;
  /** What it is called where a field is made: “Number”. */
  label: string;
  icon: LucideIcon;
  /** The value in a cell, on a card and on the page of a concept. Only shown when there is one. */
  Value: ComponentType<ValueProps>;
  /**
   * Lets the user choose or write another value, in a popup beside `anchor`. `onChange` is called with each new value; undefined takes it away. With several concepts at a time,
   * `value` is what all of them have. It can change while the popup is open, for example in another tab.
   */
  edit: (
    anchor: PopupAnchor,
    given: {
      field: Field;
      value: Live<FieldValue | undefined>;
      onChange: (value: FieldValue | undefined) => void;
    },
  ) => void;
}

/** Each is a file of its own in this folder, and a line here. */
export const FIELD_KINDS: readonly FieldKind[] = [CHOICES, TEXT, NUMBER, DATE];

/** The only way to them. Undefined for something that only a later version of the app knows: leave such a field out. */
export const fieldKindOf = (holds: FieldHolds): FieldKind | undefined =>
  FIELD_KINDS.find((kind) => kind.holds === holds);
