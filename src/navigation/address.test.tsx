import { afterEach, describe, expect, it, vi } from 'vitest';

const WEBSITE = window.location.origin;

/** The page knows its workspace from the moment when it is loaded. */
async function openAt(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  return import('./address');
}

afterEach(() => vi.restoreAllMocks());

describe('in Tech', () => {
  it('has /tech in every address that leaves the router', async () => {
    const { hrefOf, openTab } = await openAt('/tech/search');
    expect(hrefOf('/concepts/cpt_1?peek=concept:cpt_2#b')).toBe(
      '/tech/concepts/cpt_1?peek=concept:cpt_2#b',
    );
    expect(hrefOf('/')).toBe('/tech/');

    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openTab('/concepts/cpt_1');
    expect(open).toHaveBeenCalledWith('/tech/concepts/cpt_1', '_blank');
  });

  it.each([
    '/tech/search',
    '/life/search',
    '//elsewhere.example/a',
    'https://elsewhere.example/a',
    'mailto:me@example.com',
    '#passage',
  ])('leaves %s as it is', async (address) => {
    const { hrefOf } = await openAt('/tech/search');
    expect(hrefOf(address)).toBe(address);
  });

  it('knows its own pages in every form, and no other', async () => {
    const { pathOf } = await openAt('/tech/search');
    for (const address of [
      '/concepts/cpt_1?a=b#c',
      '/tech/concepts/cpt_1?a=b#c',
      `${WEBSITE}/tech/concepts/cpt_1?a=b#c`,
      `${WEBSITE}/concepts/cpt_1?a=b#c`,
    ]) {
      expect(pathOf(address), address).toBe('/concepts/cpt_1?a=b#c');
    }
    expect(pathOf('/tech')).toBe('/');
    expect(pathOf('/life/concepts/cpt_1')).toBeNull();
    expect(pathOf(`${WEBSITE}/life/concepts/cpt_1`)).toBeNull();
    expect(pathOf('https://elsewhere.example/tech/concepts/cpt_1')).toBeNull();
  });
});

describe('in Life', () => {
  it('has /life in every address, also for the API', async () => {
    const { hrefOf } = await openAt('/life/search');
    expect(hrefOf('/concepts/cpt_1')).toBe('/life/concepts/cpt_1');
    expect(hrefOf('/api/v1/backup')).toBe('/life/api/v1/backup');
    expect(hrefOf('/tech/concepts/cpt_1')).toBe('/tech/concepts/cpt_1');
  });

  it('knows its own pages, and no other', async () => {
    const { pathOf } = await openAt('/life/search');
    expect(pathOf('/concepts/cpt_1')).toBe('/concepts/cpt_1');
    expect(pathOf(`${WEBSITE}/life/concepts/cpt_1#b`)).toBe('/concepts/cpt_1#b');
    expect(pathOf('/tech/concepts/cpt_1')).toBeNull();
    expect(pathOf(`${WEBSITE}/tech/concepts/cpt_1`)).toBeNull();
  });
});
