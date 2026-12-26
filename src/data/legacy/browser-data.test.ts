import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceSnapshot } from '@/contract';
import { markdownToBlocks, STARTING_TEMPLATE_TEXTS, type RichDocument } from '@/domain';
import { readBackup } from '../backup';
import { fingerprint } from '../merge';
import { openZip } from '../zip';
import {
  exportBrowserData,
  exportKeptBrowserData,
  findBrowserData,
  prepareBrowserData,
} from './browser-data';
import { createLegacyDatabase } from './testing';

const FILE = 'version-6.zip';
const backup = new Blob([readFileSync(`${import.meta.dirname}/../earlier-versions/${FILE}`)]);
let count = 0;
let name = '';
const create = (extra?: Parameters<typeof createLegacyDatabase>[3]) =>
  createLegacyDatabase(name, FILE, backup, extra);

beforeEach(() => {
  name = `legacy-${++count}`;
  localStorage.clear();
  vi.restoreAllMocks();
});

const dates = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' };
const document = (id: string, text: string, updatedAt = dates.updatedAt): RichDocument => ({
  id,
  format: 'blocks',
  formatVersion: 1,
  createdAt: dates.createdAt,
  updatedAt,
  blocks: markdownToBlocks(text),
  plainText: text,
});
const concept = (id: string, patch: object = {}) => ({
  id,
  title: id,
  description: '',
  topicIds: [],
  status: 'new',
  priority: 'medium',
  references: [],
  documentId: null,
  archivedAt: null,
  datesSetAt: null,
  ...dates,
  ...patch,
});
/** Changes that the version before could not store. */
const leaveJournal = (entries: object[], workspaceId = 'w1', version = 6) =>
  localStorage.setItem(
    `haostudy:unsaved:${Math.random()}`,
    JSON.stringify({ version, workspaceId, entries }),
  );
const titles = ({ collections }: WorkspaceSnapshot) =>
  collections.concepts.map(({ title }) => title);
const textOf = ({ documents }: WorkspaceSnapshot, id: string) =>
  documents.find((document_) => document_.id === id)?.plainText;

describe('data that earlier versions stored in this browser', () => {
  it('is described without changing it', async () => {
    await create();
    expect(await findBrowserData(name)).toEqual({
      counts: { concepts: 3, questions: 2, boards: 1, documents: 2, files: 3 },
      changedAt: expect.stringMatching(/^2026-/) as string,
      source: 'browser:w1',
      kept: [],
    });
    const { source } = await prepareBrowserData(name);
    expect(source).toBe('browser:w1');
    expect(await prepareBrowserData(name)).toMatchObject({ source, notes: [] });
  });

  it('is not invented when there is none', async () => {
    expect(await findBrowserData(name)).toBeNull();
    await expect(prepareBrowserData(name)).rejects.toThrow('no data');
    expect((await indexedDB.databases()).map((database) => database.name)).not.toContain(name);
  });

  it('includes changes that could not be saved before the update', async () => {
    const stored = document('doc_new', 'Hello', '2026-01-02T00:00:00.000Z');
    await create({
      records: { documents: [stored], concepts: [concept('Old', { id: 'cpt_old' })] },
    });
    leaveJournal([
      {
        table: 'concepts',
        id: 'cpt_late',
        value: concept('cpt_late', { title: 'Late' }),
        at: '2026-02',
      },
      {
        table: 'concepts',
        id: 'cpt_old',
        value: null,
        base: concept('Old', { id: 'cpt_old' }),
        at: '2026-02',
      },
      {
        table: 'documents',
        id: 'doc_new',
        // The tab was closed while an earlier state of the same text was being stored.
        value: document('doc_new', 'Hello world', '2026-02-01T00:00:00.000Z'),
        base: document('doc_new', 'Hell'),
        sent: [fingerprint(stored)],
        at: '2026-02-01T00:00:00.000Z',
      },
    ]);
    leaveJournal(
      [{ table: 'concepts', id: 'x', value: concept('Of other data'), at: '2026-02' }],
      'w0',
    );
    const { snapshot, notes } = await prepareBrowserData(name);
    expect(titles(snapshot)).toContain('Late');
    expect(titles(snapshot)).not.toContain('Old');
    expect(titles(snapshot)).not.toContain('Of other data');
    expect(textOf(snapshot, 'doc_new')).toBe('Hello world');
    expect(notes).toEqual([]);
  });

  it('is taken over without what is damaged, which is named and can be downloaded', async () => {
    const broken = { id: 'doc_broken', blocks: null, plainText: 'Years of notes', updatedAt: '' };
    await create({
      records: {
        documents: [broken],
        concepts: [concept('Fine', { documentId: 'doc_broken' }), { id: 'cpt_x', title: 7 }],
      },
    });
    leaveJournal([
      {
        table: 'documents',
        id: 'doc_broken',
        value: document('doc_broken', 'More'),
        base: {},
        at: '',
      },
    ]);
    const { snapshot, notes } = await prepareBrowserData(name);
    expect(titles(snapshot)).toContain('Fine');
    expect(snapshot.documents).toHaveLength(2 + STARTING_TEMPLATE_TEXTS.length);
    expect(notes).toEqual([
      expect.stringContaining('concepts “7”') as string,
      expect.stringContaining('documents “doc_broken”') as string,
      expect.stringContaining('1 unsaved change') as string,
      '“Fine” had lost its text already',
    ]);
    const { file, problem } = await exportBrowserData(name);
    expect(problem).toContain('1 unsaved change');
    const files = await openZip(file);
    const data = JSON.parse(await (await files.get('data.json')!()).text());
    expect(data.schemaVersion).toBe(6);
    expect(data.documents).toContainEqual(broken);
    expect(data.collections.concepts).toContainEqual({ id: 'cpt_x', title: 7 });
    expect(await (await files.get('unsaved/1.json')!()).text()).toContain('More');
  });

  it('is corrected where it refers to something that does not exist', async () => {
    const relationship = (id: string, patch: object) => ({
      id,
      sourceId: 'a',
      targetId: 'b',
      typeId: 'rlt_related',
      directed: false,
      label: '',
      ...dates,
      ...patch,
    });
    const node = (id: string, patch: object) => ({
      id,
      boardId: 'brd',
      conceptId: 'a',
      x: 0,
      y: 0,
      width: 160,
      height: 48,
      shape: 'rounded',
      color: null,
      ...dates,
      ...patch,
    });
    await create({
      records: {
        concepts: [concept('a', { topicIds: ['top_gone'] }), concept('b')],
        boards: [
          {
            id: 'brd',
            name: 'Board',
            description: '',
            topicIds: [],
            hiddenRelationshipIds: ['r1', 'gone'],
            datesSetAt: null,
            ...dates,
          },
        ],
        relationships: [
          relationship('r1', { targetId: 'gone' }),
          relationship('r2', { typeId: 'rlt_gone' }),
        ],
        boardNodes: [node('n1', {}), node('n2', { x: 5 }), node('n3', { conceptId: 'gone' })],
      },
    });
    const { snapshot, notes } = await prepareBrowserData(name);
    const { relationships, boardNodes, boards, concepts } = snapshot.collections;
    expect(relationships.find(({ id }) => id === 'r1')).toBeUndefined();
    expect(relationships.find(({ id }) => id === 'r2')?.typeId).toBe('rlt_related');
    expect(boardNodes.filter(({ boardId }) => boardId === 'brd')).toHaveLength(1);
    expect(boards.find(({ id }) => id === 'brd')?.hiddenRelationshipIds).toEqual([]);
    expect(concepts.find(({ id }) => id === 'a')?.topicIds).toEqual([]);
    expect(notes).toEqual([
      '1 connection to a concept that does not exist was left out',
      '1 connection of a kind that does not exist was made “related to”',
      '2 places on a board that is taken or belongs to nothing were left out',
      '2 records with a reference to something that does not exist were corrected',
    ]);
  });

  it('comes without a file that the browser has lost', async () => {
    await create();
    const { arrayBuffer } = Blob.prototype;
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
      return this.size === 80 ? Promise.reject(new Error('disk')) : arrayBuffer.call(this);
    });
    const { snapshot, notes } = await prepareBrowserData(name);
    expect(snapshot.attachments.map((file) => file.name)).not.toContain('diagram.png');
    expect(notes).toEqual(['Damaged and left out: file “diagram.png”']);
  });

  it('does not wait forever for another tab', async () => {
    vi.useFakeTimers();
    vi.spyOn(indexedDB, 'open').mockReturnValue(new EventTarget() as IDBOpenDBRequest);
    const waiting = expect(findBrowserData(name)).rejects.toThrow('Close all other tabs');
    await vi.advanceTimersByTimeAsync(20_000);
    await waiting;
    vi.useRealTimers();
  });
});

describe('earlier data that was put aside', () => {
  const image = (id: string) => ({
    ...document('doc_kept', ''),
    blocks: [{ id: 'b1', type: 'image', props: { url: `attachment:${id}` }, children: [] }],
  });
  const imageFile = (id: string) => ({
    id,
    name: `${id}.png`,
    mimeType: 'image/png',
    size: 3,
    createdAt: dates.createdAt,
    blob: new Blob(['png'], { type: 'image/png' }),
  });
  const snapshotWith = (title: string, rest: object = {}) => ({
    collections: { concepts: [concept('cpt_kept', { title, documentId: 'doc_kept' })] },
    documents: [image('att_kept')],
    drawings: [],
    attachments: [],
    ...rest,
  });
  const info = (id: string, at: string, reason = 'replaced') => ({
    key: `kept:${id}`,
    id,
    workspaceId: `w-${id}`,
    reason,
    at,
    schemaVersion: 6,
    counts: { concepts: 1, questions: 0, boards: 0 },
  });

  it('is listed, and can be downloaded with its files and late changes', async () => {
    const late = concept('cpt_late', { title: 'Late' });
    await create({
      meta: [
        info('one', '2026-03-01'),
        {
          key: 'kept-content:one',
          snapshot: snapshotWith('First', { attachments: [imageFile('att_kept')] }),
        },
        info('two', '2026-02-01', 'upgraded'),
        // Copies from before an update were made without files.
        { key: 'kept-content:two', snapshot: snapshotWith('Second') },
        {
          key: 'kept-late:one',
          batches: [
            {
              schemaVersion: 6,
              changes: [{ table: 'concepts', id: 'cpt_late', value: late, at: '2026-04' }],
            },
          ],
        },
      ],
    });
    const { kept } = (await findBrowserData(name))!;
    expect(kept.map(({ id, reason }) => [id, reason])).toEqual([
      ['one', 'replaced'],
      ['two', 'upgraded'],
    ]);
    const restore = async (id: string) => readBackup((await exportKeptBrowserData(id, name)).file);
    const first = await restore('one');
    expect(titles(first).toSorted()).toEqual(['First', 'Late']);
    const second = await restore('two');
    expect(titles(second)).toEqual(['Second']);
    for (const { attachments, missingFiles } of [first, second]) {
      expect(await attachments[0]?.blob.text()).toBe('png');
      expect(missingFiles).toEqual([]);
    }
  });

  it('of the very first version is found as well', async () => {
    const { drawings: _, ...snapshot } = snapshotWith('Set aside');
    await create({ meta: [{ key: 'previous', id: 'w0', schemaVersion: 1, snapshot }] });
    const { kept } = (await findBrowserData(name))!;
    expect(kept).toMatchObject([{ id: 'previous', reason: 'replaced', counts: { concepts: 1 } }]);
    const { file } = await exportKeptBrowserData('previous', name);
    expect(titles(await readBackup(file))).toEqual(['Set aside']);
  });
});
