import { expect, it } from 'vitest';
import { leaveOldAddress } from './old-addresses';

const here = () => window.location.pathname + window.location.search + window.location.hash;

it.each([
  ['/', '/tech'],
  ['/concepts/cpt_1?x=y&z=%C3%A1#block', '/tech/concepts/cpt_1?x=y&z=%C3%A1#block'],
  ['/settings/ai', '/tech/settings/ai'],
  // Nothing of the workspaces from before is at the same place.
  ['/main', '/tech'],
  ['/main/boards/brd_1?a=b', '/tech'],
  ['/draft/boards#a', '/life'],
  // Not a page, and not the workspace either. It says so at its present address.
  ['/mainland', '/tech/mainland'],
  ['/technology', '/tech/technology'],
])('%s is now at %s', (old, present) => {
  const entries = window.history.length;
  window.history.replaceState({ idx: 3 }, '', old);
  leaveOldAddress();
  expect(here()).toBe(present);
  expect(window.history.length).toBe(entries);
  expect(window.history.state).toEqual({ idx: 3 });
});

it.each([
  '/tech',
  '/tech/made-up?a=b',
  '/tech/tech',
  '/life',
  '/life/folders/fol_1#a',
  '/connect?client_id=1',
])('%s stays', (path) => {
  window.history.replaceState(null, '', path);
  leaveOldAddress();
  expect(here()).toBe(path);
});

it('leads to the present address when somebody goes back to an old one', async () => {
  window.history.replaceState(null, '', '/settings/ai?a=b#c');
  const { router } = await import('./router');
  expect(here()).toBe('/tech/settings/ai?a=b#c');

  // As a tab that was open before the update has them.
  window.history.pushState(null, '', '/trash#old');
  window.history.pushState(null, '', '/tech/search');
  const { promise: isBack, resolve } = Promise.withResolvers<unknown>();
  window.addEventListener('popstate', resolve, { once: true });
  window.history.back();
  await isBack;
  expect(here()).toBe('/tech/trash#old');
  // The router is there when it has loaded the code of that page, which takes seconds on a busy computer.
  await expect
    .poll(() => router.state.location, { timeout: 60_000 })
    .toMatchObject({ pathname: '/tech/trash', hash: '#old' });
});
