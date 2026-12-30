import { afterEach, describe, expect, it, vi } from 'vitest';

const WEBSITE = window.location.origin;

/** The page knows its workspace from the moment when it is loaded. */
async function openAt(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  return import('./address');
}

afterEach(() => vi.restoreAllMocks());

describe('in the main workspace', () => {
  it('has /main in every address that leaves the router', async () => {
    const { hrefOf, openTab } = await openAt('/main/boards');
    expect(hrefOf('/concepts/cpt_1?peek=question:qst_1#b')).toBe(
      '/main/concepts/cpt_1?peek=question:qst_1#b',
    );
    expect(hrefOf('/')).toBe('/main/');

    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openTab('/boards/brd_1');
    expect(open).toHaveBeenCalledWith('/main/boards/brd_1', '_blank');
  });

  it.each([
    '/main/boards',
    '/draft/boards',
    '//elsewhere.example/a',
    'https://elsewhere.example/a',
    'mailto:me@example.com',
    '#passage',
  ])('leaves %s as it is', async (address) => {
    const { hrefOf } = await openAt('/main/boards');
    expect(hrefOf(address)).toBe(address);
  });

  it('knows its own pages in every form, and no other', async () => {
    const { pathOf } = await openAt('/main/boards');
    for (const address of [
      '/concepts/cpt_1?a=b#c',
      '/main/concepts/cpt_1?a=b#c',
      `${WEBSITE}/main/concepts/cpt_1?a=b#c`,
      `${WEBSITE}/concepts/cpt_1?a=b#c`,
    ]) {
      expect(pathOf(address), address).toBe('/concepts/cpt_1?a=b#c');
    }
    expect(pathOf('/main')).toBe('/');
    expect(pathOf('/draft/concepts/cpt_1')).toBeNull();
    expect(pathOf(`${WEBSITE}/draft/concepts/cpt_1`)).toBeNull();
    expect(pathOf('https://elsewhere.example/main/concepts/cpt_1')).toBeNull();
  });
});

describe('in Draft', () => {
  it('has /draft in every address, also for the API', async () => {
    const { hrefOf } = await openAt('/draft/boards');
    expect(hrefOf('/concepts/cpt_1')).toBe('/draft/concepts/cpt_1');
    expect(hrefOf('/api/v1/backup')).toBe('/draft/api/v1/backup');
    expect(hrefOf('/main/concepts/cpt_1')).toBe('/main/concepts/cpt_1');
  });

  it('knows its own pages, and that whole addresses without a workspace are from the main one', async () => {
    const { pathOf } = await openAt('/draft/boards');
    expect(pathOf('/concepts/cpt_1')).toBe('/concepts/cpt_1');
    expect(pathOf(`${WEBSITE}/draft/concepts/cpt_1#b`)).toBe('/concepts/cpt_1#b');
    expect(pathOf('/main/concepts/cpt_1')).toBeNull();
    expect(pathOf(`${WEBSITE}/main/concepts/cpt_1`)).toBeNull();
    expect(pathOf(`${WEBSITE}/concepts/cpt_1`)).toBeNull();
  });
});
