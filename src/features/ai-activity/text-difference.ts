import { isSameContent, type DocBlock } from '@/domain';

/** Neighboring blocks that were taken out, added, or are the same in both. */
export interface Passage {
  kind: 'removed' | 'added' | 'same';
  blocks: DocBlock[];
}

/** What has to be read to know how one text differs from another. Where only something inside a block differs, that is shown. */
export function differenceOf(from: readonly DocBlock[], to: readonly DocBlock[]): Passage[] {
  const passages: Passage[] = [];
  const add = (kind: Passage['kind'], block: DocBlock) => {
    const last = passages.at(-1);
    if (last?.kind === kind) last.blocks.push(block);
    else passages.push({ kind, blocks: [block] });
  };
  collect(from, to, add);
  return passages;
}

function collect(
  from: readonly DocBlock[],
  to: readonly DocBlock[],
  add: (kind: Passage['kind'], block: DocBlock) => void,
): void {
  const remaining = new Set(to.map(({ id }) => id));
  const earlier = new Map(from.map((block, index) => [block.id, index]));
  let next = 0;
  /** What is gone is shown where it was. */
  const addRemoved = (end: number) => {
    for (; next < end; next += 1) {
      if (!remaining.has(from[next]!.id)) add('removed', from[next]!);
    }
  };
  for (const block of to) {
    const index = earlier.get(block.id);
    if (index === undefined) {
      add('added', block);
      continue;
    }
    addRemoved(index);
    const before = from[index]!;
    const isSameItself = isSameContent({ ...before, children: [] }, { ...block, children: [] });
    if (isSameItself && !isSameContent(before.children, block.children)) {
      collect(before.children, block.children, add);
    } else if (isSameItself) {
      add('same', block);
    } else {
      add('removed', before);
      add('added', block);
    }
  }
  addRemoved(from.length);
}
