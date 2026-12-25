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

describe('versions get fewer with age', () => {
  const BY_USER = 'Edge on Windows';
  const BY_PROGRAM = 'key: Copilot';
  interface Session {
    /** Days before now, and how often the text was saved then, every ten minutes. */
    days: number;
    saves: number;
    by?: string;
  }
  /** What is kept of a text that was written like that. Each version is replaced by the next one. */
  function keep(...sessions: Session[]): string[] {
    const written = sessions.flatMap(({ days, saves, by = BY_USER }) =>
      Array.from({ length: saves }, (_, index) => ({
        name: `${days} days ago, ${index + 1} of ${saves}`,
        writtenAt: ago(days * DAY - index * 10 * MINUTE),
        writtenBy: by,
      })),
    );
    const versions = written.slice(0, -1).map((version, index) => ({
      ...version,
      revision: index + 1,
      replacedAt: written[index + 1]!.writtenAt,
    }));
    const dropped = new Set(versionsToDrop(versions, NOW));
    return versions.filter(({ revision }) => !dropped.has(revision)).map(({ name }) => name);
  }

  it('to the text at the end of each day, and later of each month', () => {
    expect(
      keep(
        { days: 400, saves: 3 },
        { days: 366, saves: 3 },
        { days: 365, saves: 3 },
        { days: 31, saves: 3 },
        { days: 30, saves: 3 },
        { days: 1, saves: 3 },
      ),
    ).toEqual([
      '400 days ago, 3 of 3',
      '365 days ago, 3 of 3',
      '31 days ago, 3 of 3',
      '30 days ago, 3 of 3',
      '1 days ago, 1 of 3',
      '1 days ago, 2 of 3',
    ]);
  });

  it('but a finished text stays when somebody goes on with it for an hour, days later', () => {
    expect(keep({ days: 8, saves: 4 }, { days: 4, saves: 6 }, { days: 0, saves: 1 })).toEqual([
      '8 days ago, 4 of 4',
      '4 days ago, 6 of 6',
    ]);
  });

  it('and what the user wrote stays, however often a program changes it on the same day', () => {
    const user = { days: 4, saves: 3 };
    const program = { days: 3.9, saves: 5, by: BY_PROGRAM };
    expect(keep(user, program, { days: 0, saves: 1 })).toEqual([
      '4 days ago, 3 of 3',
      '3.9 days ago, 5 of 5',
    ]);
  });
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
