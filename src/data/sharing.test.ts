import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Concept } from '@/domain';
import { useEntities } from './entity-store';
import { persistence } from './persistence';
import { publish } from './publish';
import { loadSharing, shareConcept, stopSharing, useSharing } from './sharing';

/** What the server says is public, and what it was asked. */
let shared: string[];
let asked: string[];
let isOffline: boolean;
/** What is sent arrives, and nobody hears of it. */
let losesAnswers: boolean;
/** A list on its way back waits for this. */
let hold: Promise<void> | null;

beforeEach(async () => {
  [shared, asked, isOffline, losesAnswers, hold] = [['cpt_a', 'cpt_b'], [], false, false, null];
  useSharing.setState({ privateAgain: [] });
  // Saving is none of its business, and would have to have a workspace.
  vi.spyOn(persistence, 'enqueue').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (path: string, { method }: RequestInit) => {
    if (isOffline) throw new TypeError('Failed to fetch');
    asked.push(`${method} ${path.replace('/api/v1', '')}`);
    const answer = { address: 'https://render.example', conceptIds: [...shared] };
    if (method === 'GET') await hold;
    const id = path.split('/').at(-1)!;
    if (method === 'DELETE') shared = shared.filter((one) => one !== id);
    if (method === 'PUT') shared = [...shared, id];
    if (losesAnswers) throw new TypeError('Failed to fetch');
    if (method === 'PUT') {
      return Response.json({ link: `https://render.example/${id}`, hasCropped: false });
    }
    return Response.json(method === 'GET' ? answer : { done: true });
  });
  show('cpt_a', 'cpt_b');
  await loadSharing();
  asked = [];
});
afterEach(() => vi.unstubAllGlobals());

const show = (...ids: string[]) =>
  useEntities.setState({ concepts: new Map(ids.map((id) => [id, { id } as Concept])) });
/** As whoever deletes concepts here. */
const deleteHere = (...ids: string[]) =>
  publish(
    ids.map((id) => ({
      collection: 'concepts',
      id,
      before: { id } as Concept,
      after: undefined,
    })),
  );
const shown = () => [...useSharing.getState().conceptIds];
const told = () => useSharing.getState().privateAgain;

it('ends it itself when undo was faster than saving', async () => {
  deleteHere('cpt_a', 'cpt_x');
  expect(shown()).toEqual(['cpt_b']);
  expect(asked).toEqual([]);
  show('cpt_a', 'cpt_b');
  await vi.waitFor(() => expect(told()).toEqual(['cpt_a']));
  expect(shared).toEqual(['cpt_b']);
  expect(shown()).toEqual(['cpt_b']);
  expect(asked).toEqual(['GET /sharing', 'DELETE /sharing/cpt_a']);
});

it('ends what another tab has shared, and what redo brings back', async () => {
  show('cpt_a', 'cpt_b', 'cpt_c');
  shared.push('cpt_c');
  deleteHere('cpt_c');
  show('cpt_a', 'cpt_b', 'cpt_c');
  await vi.waitFor(() => expect(told()).toEqual(['cpt_c']));
  expect(shared).toEqual(['cpt_a', 'cpt_b']);
  // From now on, it is like all others.
  await shareConcept('cpt_c');
  await loadSharing();
  expect(shown()).toEqual(['cpt_a', 'cpt_b', 'cpt_c']);
});

it('says nothing when what comes back was never shared', async () => {
  show('cpt_a', 'cpt_b', 'cpt_c');
  deleteHere('cpt_c');
  show('cpt_a', 'cpt_b', 'cpt_c');
  await vi.waitFor(() => expect(asked).toEqual(['GET /sharing']));
  await loadSharing();
  expect(told()).toEqual([]);
});

it('does it later when there was no connection, never shows it as shared meanwhile, and only then says so', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  deleteHere('cpt_a');
  isOffline = true;
  show('cpt_a', 'cpt_b');
  await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
  expect(told()).toEqual([]);
  isOffline = false;
  await loadSharing();
  expect(shown()).toEqual(['cpt_b']);
  expect(shared).toEqual(['cpt_b']);
  expect(told()).toEqual(['cpt_a']);
});

it('knows what was shared although the answer was lost', async () => {
  show('cpt_a', 'cpt_b', 'cpt_c');
  losesAnswers = true;
  await expect(shareConcept('cpt_c')).rejects.toThrow('not reachable');
  losesAnswers = false;
  await loadSharing();
  expect(shown()).toEqual(['cpt_a', 'cpt_b', 'cpt_c']);
});

it('shows what was shared at once, also when nothing can be asked after that', async () => {
  show('cpt_a', 'cpt_b', 'cpt_c');
  expect(await shareConcept('cpt_c')).toEqual({
    link: 'https://render.example/cpt_c',
    hasCropped: false,
  });
  expect(shown()).toEqual(['cpt_a', 'cpt_b', 'cpt_c']);
  expect(asked).toEqual(['PUT /sharing/cpt_c']);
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
