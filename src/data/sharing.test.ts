import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Concept } from '@/domain';
import { useEntities } from './entity-store';
import { endSharing, loadSharing, stopSharing, useSharing } from './sharing';

/** What the server says is public, and what it was asked. */
let shared: string[];
let asked: string[];
let isOffline: boolean;
/** A list on its way back waits for this. */
let hold: Promise<void> | null;

beforeEach(async () => {
  [shared, asked, isOffline, hold] = [['cpt_a', 'cpt_b'], [], false, null];
  vi.stubGlobal('fetch', async (path: string, { method }: RequestInit) => {
    if (isOffline) throw new TypeError('Failed to fetch');
    asked.push(`${method} ${path.replace('/api/v1', '')}`);
    const answer = { address: 'https://render.example', conceptIds: [...shared] };
    if (method === 'GET') await hold;
    const id = path.split('/').at(-1);
    if (method === 'DELETE') shared = shared.filter((one) => one !== id);
    return Response.json(method === 'GET' ? answer : { done: true });
  });
  show('cpt_a', 'cpt_b');
  await loadSharing();
  asked = [];
});
afterEach(() => vi.unstubAllGlobals());

const show = (...ids: string[]) =>
  useEntities.setState({ concepts: new Map(ids.map((id) => [id, { id } as Concept])) });
const shown = () => [...useSharing.getState().conceptIds];
const told = () => useSharing.getState().privateAgain;

it('ends it itself when undo was faster than saving', async () => {
  expect(endSharing(['cpt_a', 'cpt_x'])).toEqual(['cpt_a']);
  show('cpt_b');
  expect(shown()).toEqual(['cpt_b']);
  expect(asked).toEqual([]);
  show('cpt_a', 'cpt_b');
  expect(told()).toEqual(['cpt_a']);
  await vi.waitFor(() => expect(shared).toEqual(['cpt_b']));
  expect(asked).toEqual(['DELETE /sharing/cpt_a']);
});

it('does it later when there was no connection, and never shows it as shared meanwhile', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  endSharing(['cpt_a']);
  show('cpt_b');
  isOffline = true;
  show('cpt_a', 'cpt_b');
  await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
  isOffline = false;
  await loadSharing();
  expect(shown()).toEqual(['cpt_b']);
  expect(shared).toEqual(['cpt_b']);
});

it('says nothing about what somebody else has deleted and brought back', () => {
  const before = told();
  show('cpt_a');
  expect(shown()).toEqual(['cpt_a']);
  show('cpt_a', 'cpt_b');
  expect(told()).toBe(before);
  expect(asked).toEqual([]);
});

it('does not take an old list for a new one', async () => {
  let release = () => {};
  hold = new Promise((resolve) => (release = resolve));
  const loading = loadSharing();
  await stopSharing('cpt_a');
  hold = null;
  release();
  await loading;
  expect(shown()).toEqual(['cpt_b']);
});
