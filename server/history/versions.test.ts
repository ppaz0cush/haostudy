import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Position, WireRecords } from '@/contract';
import { startWorkspace } from '../testing/database';
import { saveChanges } from '../workspaces/save';
import { decompress, isWorthKeeping, versionsToDrop } from './versions';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = Date.parse('2026-12-25T12:00:00.000Z');
const ago = (duration: number) => new Date(NOW - duration).toISOString();

describe('content is kept before it is replaced', () => {
  const existing = {
    createdAt: ago(30 * DAY),
    writtenBy: 'Edge on Windows',
    size: 1000,
    keptAt: ago(MINUTE),
  };
  const next = { at: NOW, actor: 'Edge on Windows', size: 1010 };

  it.each([
    ['not while somebody goes on writing', {}, {}, false],
    ['every ten minutes', { keptAt: ago(10 * MINUTE) }, {}, true],
    ['when it was never kept', { keptAt: null }, {}, true],
    ['but not the first words of something new', { keptAt: null, createdAt: ago(5000) }, {}, false],
    ['before somebody else writes', {}, { actor: 'key: Copilot' }, true],
    ['when most of it disappears', {}, { size: 400 }, true],
    ['when the clocks do not agree', { keptAt: ago(-60 * MINUTE) }, {}, true],
  ])('%s', (_, patch, nextPatch, expected) => {
    expect(isWorthKeeping({ ...existing, ...patch }, { ...next, ...nextPatch })).toBe(expected);
  });
});

it('versions get fewer with age, but some of every time stay', () => {
  const versions = [
    // One every ten minutes on three days: today, a month ago, and a year ago.
    ...[0, 30, 365].flatMap((days) =>
      Array.from({ length: 12 }, (_, index) => ago(days * DAY + index * 10 * MINUTE)),
    ),
    ago(366 * DAY),
    ago(400 * DAY),
  ]
    .toSorted((a, b) => a.localeCompare(b))
    .map((replacedAt, index) => ({
      revision: index + 1,
      replacedAt,
      writtenBy: 'Edge on Windows',
    }));
  const dropped = new Set(versionsToDrop(versions, NOW));
  const kept = versions.filter(({ revision }) => !dropped.has(revision));
  expect(kept.map(({ replacedAt }) => replacedAt)).toEqual([
    ago(400 * DAY),
    ago(365 * DAY),
    ago(30 * DAY),
    ...Array.from({ length: 12 }, (_, index) => ago((11 - index) * 10 * MINUTE)),
  ]);
});

it('what the user had written last stays, however often a program changes it afterwards', () => {
  const written = (days: number, revision: number, writtenBy: string) => ({
    revision,
    replacedAt: ago(days * DAY - revision * MINUTE),
    writtenBy,
  });
  const byUser = 'Edge on Windows';
  const byProgram = 'key: Copilot';
  for (const days of [3, 100]) {
    const versions = [
      written(days, 1, byUser),
      written(days, 2, byUser),
      written(days, 3, byProgram),
      written(days, 4, byProgram),
    ];
    expect(versionsToDrop(versions, NOW)).toEqual([3, 1]);
  }
});

describe('saving a document', () => {
  let id: string;
  let known: Position;

  beforeEach(async () => {
    ({ id, known } = await startWorkspace());
  });

  const save = async (text: string, actor = 'Edge on Windows') => {
    const value: WireRecords['documents'] = {
      id: 'doc_1',
      format: 'blocks',
      formatVersion: 1,
      blocks: JSON.stringify([{ id: 'b', text, url: 'attachment:att_picture', x: 'drw_sketch' }]),
      plainText: text,
      createdAt: '2026-01-02T03:04:05.678Z',
      updatedAt: '2026-01-02T03:04:05.678Z',
    };
    const changes = [{ table: 'documents' as const, id: 'doc_1', value }];
    const batch = crypto.randomUUID();
    const request = { since: known, batch, changes, lost: [], late: false };
    known = await saveChanges(env.DB, id, request, actor);
    return value;
  };
  const versions = async () => {
    const { results } = await env.DB.prepare(
      'SELECT revision, written_by, record, refers_to FROM content_versions ORDER BY revision',
    ).all<{ revision: number; written_by: string; record: number[] | string; refers_to: string }>();
    return Promise.all(
      results.map(async ({ record, ...rest }) => ({
        ...rest,
        record: JSON.parse(await decompress(record)) as unknown,
      })),
    );
  };

  it('keeps what an assistant is about to change, with everything it needs', async () => {
    const original = await save('My own words');
    const { revision } = known;
    await save('Words of an assistant', 'key: Copilot');
    expect(await versions()).toEqual([
      {
        revision,
        written_by: 'Edge on Windows',
        record: original,
        refers_to: '["att_picture","drw_sketch"]',
      },
    ]);
  });

  it('keeps a very long text as well, without the time that compressing would take', async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO files VALUES ('f', 1, '')"),
      env.DB.prepare(
        "INSERT INTO attachments VALUES (?1, 'att_picture', 'p', 'image/png', 1, 'f', '', 1), (?1, 'att_other', 'p', 'image/png', 1, 'f', '', 1)",
      ).bind(id),
    ]);
    const original = await save('Many "words". '.repeat(20_000));
    await save('Words of an assistant', 'key: Copilot');
    const [version, ...others] = await versions();
    expect(others).toEqual([]);
    expect(version).toMatchObject({ record: original, refers_to: '["att_picture"]' });
    const { results } = await env.DB.prepare(
      'SELECT typeof(record) AS type FROM content_versions',
    ).all();
    expect(results).toEqual([{ type: 'text' }]);
  });

  it('does not keep every keystroke', async () => {
    await save('A');
    // The document was created long ago, so the state before this session is kept once.
    await save('A b');
    await save('A b c');
    await save('A b c d');
    expect(await versions()).toHaveLength(1);
  });
});
