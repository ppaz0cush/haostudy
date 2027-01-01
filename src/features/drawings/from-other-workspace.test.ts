import { describe, expect, test } from 'vitest';
import type { Branch } from '@/domain';
import { OTHER_SPACE, SPACE } from '@/shared/config/space';
import { asOnCanvas, asPasted, asStored } from './excalidraw/concept-links';
import { copyBranchTo, readPasted } from './mindmap/clipboard';

const LINK = '/concepts/cpt_kafka';

describe('something that points to a concept, copied from one drawing into another', () => {
  function copyBranch() {
    const all = new Map<string, string>();
    const clipboard = {
      getData: (type: string) => all.get(type) ?? '',
      setData: (type: string, text: string) => void all.set(type, text),
    } as DataTransfer;
    const named = { text: 'Kafka', link: LINK, isNamed: true, note: 'Fast' } as const;
    const root: Branch = { id: 'kafka', children: [], ...named };
    copyBranchTo(clipboard, { root, lines: [] }, root.id);
    return { clipboard, all };
  }
  const shape = { link: LINK, customData: { note: 'Fast' } };

  test('still does in the same workspace', () => {
    expect(readPasted(copyBranch().clipboard)).toMatchObject([{ text: 'Kafka', link: LINK }]);
    expect(asPasted(asOnCanvas([shape])).map(asStored)).toEqual([shape]);
  });

  test('is only its words and its note in the other one, which has no such concept', () => {
    const { clipboard, all } = copyBranch();
    for (const [type, text] of all) all.set(type, text.replace(`"${SPACE}"`, `"${OTHER_SPACE}"`));
    const [branch] = readPasted(clipboard);
    expect(branch).toMatchObject({ text: 'Kafka', note: 'Fast' });
    expect(branch).not.toHaveProperty('link');

    const copied = asOnCanvas([shape]).map((one) => ({
      ...one,
      customData: { ...one.customData, space: OTHER_SPACE },
    }));
    expect(asPasted(copied).map(asStored)).toEqual([{ ...shape, link: null }]);
  });
});
