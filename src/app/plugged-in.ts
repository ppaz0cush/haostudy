import { CONCEPT_SECTIONS, NEW_ENTRIES } from '@/features/concepts';
import { PAGE_BLOCKS } from '@/features/documents';
import { practiceAction, practiceHistory } from '@/features/practice';
import { TABLE_ACTIONS } from '@/features/tables';

/**
 * What the features of Tech and Life bring for each other: a line for each, in the order in which the user sees them. Nobody else names them, so taking a line away takes the
 * part away. What only one feature can have is listed there: kinds of drawing (`features/drawings/engines.ts`), ways to show a table view (`features/tables/layouts.ts`) and what
 * a field holds (`features/fields/field-kinds.ts`).
 *
 * Everything in these lists is loaded with the app. So an entry is small, and gets what it shows with `lazy`.
 */
export function plugIn(): void {
  NEW_ENTRIES.plug([]);
  TABLE_ACTIONS.plug([practiceAction]);
  PAGE_BLOCKS.plug([]);
  CONCEPT_SECTIONS.plug([practiceHistory]);
}
