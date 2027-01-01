import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import {
  currentSchemaVersion,
  type ContentVersions,
  type PastRecord,
  type RecordHistory,
  type TrashPage,
} from '@/contract';
import { createClient, createKey, signedInClient } from '../testing/client';
import {
  concept,
  drawing,
  kind as kindOfConnection,
  topic,
  removal,
  startSaving,
  text,
} from '../testing/records';
import { LOAD_AGAIN, readDelta } from '../workspaces/delta';
import { requireWorkspace } from '../workspaces/workspaces';
import { readHistory, readVersion, readVersions } from './records';
import { tidyUp } from './retention';

const db = env.DB;
let user: Awaited<ReturnType<typeof startSaving>>;

beforeEach(async () => {
  user = await startSaving();
});

const history = async (id: string, before?: number) =>
  JSON.parse(await readHistory(db, user.id, 'concepts', id, before)) as RecordHistory;

describe('the versions of a text', () => {
  it('say when and by whom they were written, and can be read', async () => {
    await user.save([text('doc_1', 'First')]);
    await user.save([text('doc_1', 'Second')], { actor: 'key: Copilot' });
    const { current, earlier } = await readVersions(db, user.id, 'documents', 'doc_1');
    expect(current).toMatchObject({ revision: user.revision, writtenBy: 'key: Copilot' });
    expect(earlier).toMatchObject([
      {
        revision: user.revision - 1,
        writtenBy: 'Chrome on Windows',
        size: expect.any(Number) as number,
      },
    ]);
    const version = JSON.parse(
      await readVersion(db, user.id, 'documents', 'doc_1', earlier[0]!.revision),
    ) as PastRecord;
    expect(version).toMatchObject({
      dataVersion: currentSchemaVersion(),
      value: { id: 'doc_1', plainText: 'First' },
    });
    await expect(readVersion(db, user.id, 'documents', 'doc_1', 999)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('include one that was only just written when the user decides to replace it', async () => {
    const recent = { ...text('doc_1', 'Just written') };
    const now = new Date().toISOString();
    recent.value = { ...recent.value!, createdAt: now, updatedAt: now } as never;
    await user.save([recent]);
    await user.save([text('doc_1', 'Just written, too')]);
    expect((await readVersions(db, user.id, 'documents', 'doc_1')).earlier).toHaveLength(0);
    await user.save([{ ...text('doc_1', 'Restored'), keepsVersion: true }]);
    expect((await readVersions(db, user.id, 'documents', 'doc_1')).earlier).toHaveLength(1);
  });

  it('exist for drawings as well, without the picture that a browser makes of what somebody else has drawn', async () => {
    const drawn = (content: string, updatedAt: string, contentKey?: string) => {
      const { value, ...change } = drawing('drw_1', content);
      const preview = contentKey
        ? { attachmentId: 'att_1', width: 1, height: 1, contentKey }
        : null;
      return { ...change, value: { ...value!, updatedAt, preview } as typeof value };
    };
    await user.save([drawn('{"by":"user"}', '2026-12-01T10:00:00.000Z')]);
    const ai = '{"by":"AI"}';
    await user.save([drawn(ai, '2026-12-01T11:00:00.000Z')], { actor: 'key: Copilot' });
    await user.save([drawn(ai, '2026-12-01T11:00:00.000Z', 'made')]);
    const present = await readVersions(db, user.id, 'drawings', 'drw_1');
    expect(present).toMatchObject({
      current: { revision: user.revision, writtenBy: 'key: Copilot' },
      earlier: [{ writtenBy: 'Chrome on Windows' }],
    });

    await user.save([drawn('{"by":"user again"}', '2026-12-01T12:00:00.000Z')]);
    const { current, earlier } = await readVersions(db, user.id, 'drawings', 'drw_1');
    expect([current!, ...earlier].map(({ writtenBy }) => writtenBy)).toEqual([
      'Chrome on Windows',
      'key: Copilot',
      'Chrome on Windows',
    ]);
  });

  it('can be read when they are too long to be compressed', async () => {
    const long = 'Many "words". '.repeat(20_000);
    await user.save([text('doc_1', long)]);
    await user.save([text('doc_1', 'Short')], { actor: 'key: Copilot' });
    const [version] = (await readVersions(db, user.id, 'documents', 'doc_1')).earlier;
    const read = await readVersion(db, user.id, 'documents', 'doc_1', version!.revision);
    expect(JSON.parse(read)).toMatchObject({
      dataVersion: currentSchemaVersion(),
      value: { plainText: long },
    });
  });
});

describe('the history of a record', () => {
  it('has its earlier states and edits that were overruled, latest first', async () => {
    await user.save([concept('cpt_1', { title: 'One' })]);
    await user.save([concept('cpt_1', { title: 'Two' })], {
      actor: 'key: Copilot',
      lost: [concept('cpt_1', { title: 'Overruled' })],
    });
    await user.save([concept('cpt_1', { title: 'Three' })]);
    const { states, next } = await history('cpt_1');
    expect(
      states.map(({ kind, actor, value }) => [kind, actor, (value as { title: string }).title]),
    ).toEqual([
      ['update', 'Chrome on Windows', 'Two'],
      ['lost', 'key: Copilot', 'Overruled'],
      ['update', 'key: Copilot', 'One'],
    ]);
    expect(states[0]!.dataVersion).toBe(currentSchemaVersion());
    expect(next).toBeNull();
  });

  it('can be read in pages without losing anything', async () => {
    for (let index = 0; index <= 130; index += 1) {
      await user.save([concept('cpt_1', { title: `Title ${index}` })], {
        lost: index === 31 ? [concept('cpt_1', { title: 'Overruled' })] : [],
      });
    }
    const first = await history('cpt_1');
    const second = await history('cpt_1', first.next!);
    const titles = [...first.states, ...second.states].map(
      ({ value }) => (value as { title: string }).title,
    );
    expect(titles).toHaveLength(131);
    expect(new Set(titles).size).toBe(131);
    expect(second.next).toBeNull();
  });
});

describe('after a long time', () => {
  /** Makes everything so far older. */
  const age = async (days: number) => {
    await db
      .prepare(
        `UPDATE changes SET at = strftime('%Y-%m-%dT%H:%M:%fZ', at, ?1) WHERE workspace_id = ?2`,
      )
      .bind(`-${days} days`, user.id)
      .run();
  };
  const kinds = async () => {
    const { results } = await db
      .prepare(
        "SELECT record_id || ' ' || kind AS row FROM changes WHERE workspace_id = ?1 ORDER BY revision, record_id",
      )
      .bind(user.id)
      .all<{ row: string }>();
    return results.map(({ row }) => row);
  };
  const tidy = async () =>
    db.batch(tidyUp(db, { ...(await requireWorkspace(db, user.id)), tidied_at: null }));

  const changedTopic = (name: string): RecordChange => {
    const { value, ...change } = topic('top_1');
    return { ...change, value: { ...value!, name } as never };
  };

  it('keeps the trash with what belongs to it, overruled edits, and one state a month', async () => {
    await user.save([concept('cpt_1', { title: 'A' }), concept('cpt_2'), topic('top_1')]);
    await user.save([concept('cpt_1', { title: 'B' })], { lost: [concept('cpt_1')] });
    await user.save([concept('cpt_1', { title: 'C' })]);
    await user.save([
      removal('concepts', 'cpt_2', 'step-1'),
      { ...changedTopic('Q'), step: 'step-1' },
    ]);
    await age(100);
    await user.save([concept('cpt_1', { title: 'D' })]);
    await tidy();
    expect(await kinds()).toEqual([
      'cpt_1 lost',
      'cpt_1 update',
      'cpt_2 delete',
      'top_1 update',
      'cpt_1 update',
    ]);
    const { states } = await history('cpt_1');
    expect(states.map(({ value }) => (value as { title: string }).title)).toEqual([
      'C',
      'B',
      'cpt_1',
    ]);
  });

  it('keeps how everything was before a program changed it', async () => {
    await user.save([concept('cpt_1', { title: 'My words' }), topic('top_1')]);
    const actor = 'key: Copilot';
    for (const title of ['Its words', 'Its other words']) {
      await user.save([concept('cpt_1', { title }), changedTopic(title)], { actor });
    }
    await age(100);
    await tidy();
    const { states } = await history('cpt_1');
    expect(states.map(({ value }) => (value as { title: string }).title)).toContain('My words');
    expect((await kinds()).filter((kind) => kind === 'top_1 update')).toHaveLength(2);
  });

  it('keeps everything in the trash, whatever it is', async () => {
    await user.save([concept('cpt_1'), topic('top_1'), kindOfConnection('rlt_1')]);
    const deleted = [
      ['topics', 'top_1'],
      ['concepts', 'cpt_1'],
      ['relationshipTypes', 'rlt_1'],
    ] as const;
    await user.save(deleted.map(([table, id]) => removal(table, id, 'step-1')));
    await age(1000);
    await tidy();
    expect((await kinds()).toSorted()).toEqual(deleted.map(([, id]) => `${id} delete`).toSorted());
  });

  it('forgets what programs were told, which can contain text that was deleted for good', async () => {
    const remember = (key: string, days: number) =>
      db
        .prepare("INSERT INTO remembered_answers VALUES ('ses_1', ?1, 'r', '{}', ?2)")
        .bind(key, new Date(Date.now() - days * 24 * 60 * 60_000).toISOString());
    await db.batch([remember('old', 2), remember('new', 0)]);
    await tidy();
    const { results } = await db.prepare('SELECT key FROM remembered_answers').all();
    expect(results).toEqual([{ key: 'new' }]);
  });

  it('does not forget that everybody has to load everything again, and thins out nothing that is newer', async () => {
    await user.save([concept('cpt_1')]);
    await age(100);
    await user.save([concept('cpt_1', { title: 'B' })]);
    await user.save([concept('cpt_1', { title: 'C' })]);
    await db.prepare(LOAD_AGAIN).bind('by hand').run();
    await tidy();
    const { revision, log_revision, log_head } = await requireWorkspace(db, user.id);
    expect({ log_revision, log_head }).toEqual({ log_revision: revision, log_head: 'by hand' });
    expect(await kinds()).toEqual(['cpt_1 update', 'cpt_1 update']);
  });

  it('still tells computers that were away for less than that what they have missed', async () => {
    await user.save([concept('cpt_1')]);
    const { revision, head } = await requireWorkspace(db, user.id);
    await age(100);
    await user.save([concept('cpt_1', { title: 'B' })]);
    await user.save([concept('cpt_1', { title: 'C' })]);
    await tidy();
    expect(await kinds()).toEqual(['cpt_1 update', 'cpt_1 update']);
    const missed = await readDelta(db, await requireWorkspace(db, user.id), { revision, head });
    expect(JSON.parse(missed)).toMatchObject({ changes: [{ id: 'cpt_1', value: { title: 'C' } }] });
  });
});

describe('the addresses', () => {
  it('answer programs with a key, but only a browser can delete for good', async () => {
    const browser = await signedInClient();
    await user.save([text('doc_1', 'First'), concept('cpt_1', { documentId: 'doc_1' })]);
    await user.save([text('doc_1', 'Second')], { actor: 'key: Copilot' });
    await user.save([removal('concepts', 'cpt_1', 'step-1')]);
    const program = createClient({ key: await createKey(browser, 'Copilot') });
    const path = `/workspaces/${user.id}`;

    const versions = await program.ask<ContentVersions>(
      'GET',
      `${path}/records/documents/doc_1/versions`,
    );
    const { revision } = versions.earlier[0]!;
    expect(
      await program.ask('GET', `${path}/records/documents/doc_1/versions/${revision}`),
    ).toMatchObject({ value: { plainText: 'First' } });
    expect(await program.ask('GET', `${path}/records/concepts/cpt_1/history`)).toMatchObject({
      states: [{ kind: 'delete' }],
    });
    expect(await program.ask('GET', `${path}/ownerless`)).toEqual({ items: [], total: 0 });
    const trash = await program.ask<TrashPage>('GET', `${path}/trash`);
    expect(trash.entries).toHaveLength(1);
    expect(await program.ask('GET', `${path}/trash/step-1`)).toMatchObject({
      records: [{ id: 'cpt_1' }],
    });

    const request = { until: trash.revision };
    expect(await program.ask('POST', `${path}/trash/purge`, request)).toMatchObject({
      error: { code: 'forbidden' },
    });
    expect(await browser.ask('POST', `${path}/trash/purge`, request)).toEqual({ done: true });

    // The trash does not have files, so a program cannot use the way of the app, on which it could delete them.
    const since = { revision: user.revision, head: '' };
    const changes = [removal('attachments', 'att_1')];
    expect(
      await program.ask('POST', `${path}/changes`, { since, batch: 'batch-1', changes }),
    ).toMatchObject({ error: { code: 'forbidden' } });
    expect((await program.ask<TrashPage>('GET', `${path}/trash`)).entries).toEqual([]);
  });
});
