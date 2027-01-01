import type { Id, TextCollection } from '@/domain';
import { none, type Selection } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { askAbout, loadQuestions } from './questions';
import type { NewText } from './schema';
import { loadShown, referencesIn, toBlocks, writeText } from './text';

interface FirstText {
  load: readonly Selection[];
  write: (copy: WorkingCopy, table: TextCollection, id: Id) => void;
}

/** The text that a page gets while its concept is created. */
export function firstText(content: NewText | undefined): FirstText {
  if (!content) return { load: [], write: () => {} };
  const blocks = toBlocks(content);
  return {
    load: [none('documents'), ...loadShown(referencesIn(blocks)), ...loadQuestions(blocks)],
    write: (copy, table, id) => {
      writeText(copy, { owner: { table, id }, blocks });
      askAbout(copy, id, [], blocks);
    },
  };
}
