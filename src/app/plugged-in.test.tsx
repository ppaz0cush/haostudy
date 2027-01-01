import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BLOCK_KINDS, fitsRule } from '@/domain';
import type { PageBlock } from '@/features/documents';
import { AS_PLANNED, compareWithPlan } from '../../tests/not-yet';

const PLUGGED = Object.entries(BLOCK_KINDS).filter(([, { isPluggedIn }]) => isPluggedIn);

describe('the blocks that features bring', () => {
  let blocks: readonly PageBlock[];
  beforeAll(async () => {
    // Nothing is left out there.
    window.history.replaceState(null, '', '/tech');
    vi.resetModules();
    const { plugIn } = await import('./plugged-in');
    plugIn();
    blocks = (await import('@/features/documents')).PAGE_BLOCKS.all();
  });

  it('are those that the domain knows, and so the server', () => {
    const missing = PLUGGED.filter(([type]) => !blocks.some(({ id }) => id === type));
    expect(
      compareWithPlan(
        'blocks',
        missing.map(([type]) => type),
      ),
    ).toEqual(AS_PLANNED);
    const unknown = blocks.filter(({ id }) => !PLUGGED.some(([type]) => type === id));
    expect(
      unknown.map(({ id }) => id),
      'Say in BLOCK_KINDS (src/domain/document/vocabulary.ts) what they have, with `isPluggedIn`',
    ).toEqual([]);
  });

  it('have the properties that the domain knows, and nothing of another type', () => {
    for (const { id, props } of blocks) {
      const known = BLOCK_KINDS[id]!.props;
      expect(Object.keys(props).toSorted(), id).toEqual(Object.keys(known).toSorted());
      for (const [name, value] of Object.entries(props)) {
        expect(fitsRule(value, known[name]!), `${id}.${name}`).toBe(true);
      }
    }
  });
});
