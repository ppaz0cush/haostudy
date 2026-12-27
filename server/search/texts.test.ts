import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeText } from '@/domain';
import { prepareAllTexts } from '../testing/search';
import { concept, drawing, question, removal, startSaving, text } from '../testing/records';
import {
  activateWorkspace,
  createWorkspace,
  deleteWorkspace,
  describeCurrentWorkspace,
} from '../workspaces/workspaces';
import { LOAD_AGAIN } from '../workspaces/delta';
import { importRecords } from '../workspaces/import';
import { search } from './search';
import { foldForSearch } from './fold';

let user: Awaited<ReturnType<typeof startSaving>>;
beforeEach(async () => {
  user = await startSaving();
});

const find = async (query: string) => {
  await prepareAllTexts();
  const request = { query, archived: 'any', titles: 'yes', limit: 20, offset: 0 } as const;
  return (await search(env.DB, request)).items.map(({ id }) => id);
};
const countRows = (table: string) =>
  env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>('n');

describe('the texts that are prepared for the search', () => {
  it('follow every change', async () => {
    await user.save([
      text('doc', 'About overselling'),
      concept('sale', { documentId: 'doc', description: 'Many buyers' }),
    ]);
    expect(await find('overselling')).toEqual(['sale']);

    await user.save([text('doc', 'About queues', ['drw']), drawing('drw')]);
    expect(await find('overselling')).toEqual([]);
    expect(await find('queues')).toEqual(['sale']);
    expect(await find('drw')).toEqual(['sale']);

    await user.save([question('ask', { note: 'Think of buyers', answerDocumentId: 'doc' })]);
    expect(await find('buyers')).toEqual(['ask', 'sale']);

    await user.save([
      removal('questions', 'ask'),
      concept('sale', { title: 'Sale of many', description: 'Many buyers', documentId: null }),
      removal('documents', 'doc'),
    ]);
    expect(await find('queues')).toEqual([]);
    expect(await find('buyers')).toEqual(['sale']);
    // The concept and the drawing.
    expect(await countRows('search_texts')).toBe(2);
  });

  it('find a title across its line breaks like one without any', async () => {
    await user.save([
      concept('other', { title: 'Design of a large system design' }),
      concept('lines', { title: 'System\nDesign' }),
    ]);
    expect(await find('system design')).toEqual(['lines', 'other']);
  });

  it('are complete when several searches begin at once', async () => {
    await user.save([concept('sale', { description: 'Overselling' })]);
    const searches = Array.from({ length: 5 }, () => find('overselling'));
    expect(await Promise.all(searches)).toEqual(searches.map(() => ['sale']));
    expect(await countRows('search_progress')).toBe(1);
  });

  it('belong to the data that is in use', async () => {
    await user.save([concept('sale', { description: 'Overselling' })]);
    expect(await find('overselling')).toEqual(['sale']);

    const other = await createWorkspace(env.DB, null);
    const value = concept('ticket', { description: 'Overselling' }).value!;
    await importRecords(env.DB, other, 'concepts', 'records', [value], 'browser');
    expect(await find('overselling')).toEqual(['sale']);
    await activateWorkspace(env.DB, other);
    expect(await find('overselling')).toEqual(['ticket']);

    await activateWorkspace(env.DB, user.id);
    expect(await find('overselling')).toEqual(['sale']);
    await activateWorkspace(env.DB, other);
    await deleteWorkspace(env.DB, user.id);
    expect(await find('overselling')).toEqual(['ticket']);
  });

  it('are not kept for data that is deleted', async () => {
    await user.save([concept('sale')]);
    await find('sale');
    await activateWorkspace(env.DB, await createWorkspace(env.DB, null));
    await deleteWorkspace(env.DB, user.id);
    expect(await countRows('search_texts')).toBe(0);
    expect(await countRows('search_progress')).toBe(0);
  });

  it.each([
    [
      'somebody has changed the data past the server and says so',
      LOAD_AGAIN.replaceAll('?1', "'by hand'"),
    ],
    [
      'the log does not reach back that far any more',
      `UPDATE workspaces SET log_revision = revision, log_head = head`,
    ],
    ['they were made in another way', 'UPDATE search_progress SET form = 0'],
  ])('are made again when %s', async (_, meanwhile) => {
    await user.save([concept('sale', { description: 'Overselling' })]);
    await find('overselling');
    // Not in the log, so only somebody who reads everything can know it.
    await env.DB.prepare("UPDATE concepts SET description = 'Queues'").run();
    await user.save([concept('other')]);
    expect(await find('queues')).toEqual([]);
    await user.save([concept('third')]);
    await env.DB.prepare(meanwhile).run();
    expect(await find('queues')).toEqual(['sale']);
    expect((await describeCurrentWorkspace(env.DB))!.id).toBe(user.id);
  });
});

describe('the form in which texts are searched', () => {
  it('marks where words begin', () => {
    expect(foldForSearch('  Rate-Limit\tof  the\n\nAPI (v2)')).toBe(
      ' rate-limit of the\n \n api (v2)\n limit\n v2',
    );
  });

  it('has not changed since the texts of the user were prepared', async () => {
    const letters = Array.from({ length: 0x1f_ff - 0xa0 }, (_, index) =>
      String.fromCodePoint(0xa0 + index),
    );
    const folded = foldForSearch(letters.map((letter) => `a${letter}b`).join(' '));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(folded));
    const [first] = new BigUint64Array(digest);
    // Raise FORM in texts.ts together with this, or words that were written before are not found any more.
    expect(first).toBe(7_127_801_985_694_401_393n);
    expect(normalizeText('Đồng bộ')).toBe('dong bo');
  });
});
