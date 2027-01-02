import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  addRenderPage,
  changeRenderPage,
  deleteRenderPage,
  loadRenderPages,
  stopSharingListed,
  useRender,
} from './render';
import { asSent, createServer } from './testing-server';

/** What a test does to the way between the page and the server. */
let way: {
  isOffline: boolean;
  /** What is added arrives, and nobody hears of it. */
  losesAnswers: boolean;
  /** These wait until the test lets them go: a list on its way back, and a change before it arrives. */
  holds: string[];
  held: { method: string; go: () => void }[];
};

beforeEach(async () => {
  way = { isOffline: false, losesAnswers: false, holds: [], held: [] };
  const { fetch, env, session } = await createServer();
  const wait = async (method: string) => {
    if (way.holds.includes(method)) {
      await new Promise<void>((go) => way.held.push({ method, go }));
    }
  };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const method = init.method!;
    if (way.isOffline) throw new TypeError('Failed to fetch');
    if (method !== 'GET') await wait(method);
    const answer = await fetch(asSent(`http://localhost${path}`, init, session), env);
    if (way.losesAnswers && method === 'POST') throw new TypeError('Failed to fetch');
    if (method === 'GET') await wait(method);
    return answer;
  });
  await loadRenderPages();
});
afterEach(() => vi.unstubAllGlobals());

const shown = () => useRender.getState().pages!.map(({ title, link }) => `${title} /${link}`);
const add = (link: string) =>
  addRenderPage(new Blob([`<title>${link}</title>`]), {
    id: `pag_${link.padEnd(12, '0')}`,
    link,
    title: link,
  });
const areHeld = (count: number) => vi.waitFor(() => expect(way.held).toHaveLength(count));

it('shows both changes of a page, also when they arrive in the wrong order', async () => {
  const page = await add('kafka');
  way.holds = ['PATCH'];
  const renaming = changeRenderPage(page, { title: 'Kafka' });
  const moving = changeRenderPage(page, { link: 'kafka-ack' });
  await areHeld(2);
  way.held[1]!.go();
  // The server does not know the other one yet.
  expect(await moving).toMatchObject({ title: 'kafka', link: 'kafka-ack' });
  expect(shown()).toEqual(['Kafka /kafka-ack']);
  way.held[0]!.go();
  await renaming;
  expect(shown()).toEqual(['Kafka /kafka-ack']);
});

it('takes back only what the server has refused', async () => {
  const page = await add('kafka');
  await add('redis');
  const taken = changeRenderPage(page, { link: 'redis' });
  const renaming = changeRenderPage(page, { title: 'Kafka' });
  await expect(taken).rejects.toMatchObject({ code: 'link_taken' });
  expect(shown()).toEqual(['redis /redis', 'Kafka /kafka']);
  const renamed = await renaming;

  way.isOffline = true;
  await expect(deleteRenderPage(renamed)).rejects.toThrow('not reachable');
  expect(shown().toSorted()).toEqual(['Kafka /kafka', 'redis /redis']);
});

it('does not bring a page back because of a list that is older than its end', async () => {
  const page = await add('kafka');
  await add('redis');
  way.holds = ['GET', 'DELETE'];
  const before = loadRenderPages();
  await areHeld(1);
  const deleting = deleteRenderPage(page);
  await areHeld(2);
  const meanwhile = loadRenderPages();
  await areHeld(3);
  const [asked, deletion, askedLater] = way.held;
  asked!.go();
  askedLater!.go();
  await meanwhile;
  deletion!.go();
  await deleting;
  expect(shown()).toEqual(['redis /redis']);

  // The first one has asked again, and that answer is from before the end as well.
  way.holds = [];
  for (const { go } of way.held) go();
  await before;
  expect(shown()).toEqual(['redis /redis']);
});

it('shows a concept as shared until the server has ended that', async () => {
  const concept = {
    id: 'cpt_a',
    title: 'Kafka',
    workspace: 'tech',
    since: '2027-01-02T03:04:05.678Z',
    updatedAt: '2027-01-02T03:04:05.678Z',
  } as const;
  useRender.setState({ concepts: [concept] });
  const ids = () => useRender.getState().concepts.map(({ id }) => id);
  way.holds = ['DELETE'];
  way.isOffline = true;
  await expect(stopSharingListed(concept)).rejects.toThrow('not reachable');
  expect(ids()).toEqual(['cpt_a']);

  way.isOffline = false;
  const ending = stopSharingListed(concept);
  expect(ids()).toEqual([]);
  await areHeld(1);
  way.held[0]!.go();
  await ending;
  expect(ids()).toEqual([]);
});

it('makes one page when the answer was lost and it is sent again', async () => {
  way.losesAnswers = true;
  await expect(add('kafka')).rejects.toThrow('not reachable');
  way.losesAnswers = false;
  await add('kafka');
  await loadRenderPages();
  expect(shown()).toEqual(['kafka /kafka']);
});
