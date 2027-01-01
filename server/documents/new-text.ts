import type { Id, TextCollection } from '@/domain';
import { none, type Selection } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { requireHisUntouched } from './his';
import type { NewText } from './schema';
import { loadShown, referencesIn, toBlocks, writeText } from './text';

interface FirstText {
  load: readonly Selection[];
  write: (
    copy: WorkingCopy,
    table: Exclude<TextCollection, 'attempts' | 'practiceResults'>,
    id: Id,
  ) => void;
}

/** The text that a concept, question or template gets while it is created. */
export function firstText(content: NewText | undefined): FirstText {
  if (!content) return { load: [], write: () => {} };
  const blocks = toBlocks(content);
  requireHisUntouched([], blocks);
  return {
    load: [none('documents'), ...loadShown(referencesIn(blocks))],
    write: (copy, table, id) => writeText(copy, { owner: { table, id }, blocks }),
  };
}
