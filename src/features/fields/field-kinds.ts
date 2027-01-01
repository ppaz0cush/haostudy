import type { FieldHolds } from '@/domain';
import type { FieldKind } from './field-kind';
import { CHOICES } from './kinds/choices';
import { DATE } from './kinds/date';
import { NUMBER } from './kinds/number';
import { TEXT } from './kinds/text';

/** Each is a file of its own in this folder, and a line here. */
export const FIELD_KINDS: readonly FieldKind[] = [CHOICES, TEXT, NUMBER, DATE];

/** The only way to them. Undefined for something that only a later version of the app knows: leave such a field out. */
export const fieldKindOf = (holds: FieldHolds): FieldKind | undefined =>
  FIELD_KINDS.find((kind) => kind.holds === holds);
