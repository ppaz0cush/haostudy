import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange, TrashPage, WireRecords } from '@/contract';
import { BASES } from '@/domain';
import { writeRecords } from '../records/write';
import { startWriter } from '../testing/ai-writer';
import { signedInClient } from '../testing/client';
import { startProgram, type Program } from '../testing/program';
import { board, concept, connection, kind, removal } from '../testing/records';
import { inSpace } from './spaces';
import { saveChanges } from './save';
import { findCurrentWorkspace } from './workspaces';

type Kind = WireRecords['relationshipTypes'];
type Side = Pick<Program, 'ask' | 'workspaceId' | 'store'>;

let main: Program;
let draft: Side;
beforeEach(async () => {
  main = await startProgram();
  draft = await main.startDraft();
});

const recordsIn = async <K extends 'relationshipTypes' | 'relationships' | 'boards'>(
  { ask, workspaceId }: Side,
  table: K,
) => {
  const { records } = await ask<{ records: WireRecords[K][] }>(
    'GET',
    `/workspaces/${workspaceId}/records/${table}`,
  );
  return records;
};
/** Without the one that is always there. */
const namesIn = async (side: Side) =>
  (await recordsIn(side, 'relationshipTypes'))
    .filter(({ id }) => id !== 'rlt_related')
    .map(({ name }) => name)
    .toSorted();
const typesIn = async (side: Side) =>
  Object.fromEntries(
    (await recordsIn(side, 'relationships')).map(({ id, typeId }) => [id, typeId]),
  );
const trashOf = async ({ ask, workspaceId }: Side) =>
  (await ask<TrashPage>('GET', `/workspaces/${workspaceId}/trash`)).entries;
const revisionOf = async ({ workspaceId }: Pick<Side, 'workspaceId'>) =>
  (await env.DB.prepare('SELECT revision FROM workspaces WHERE id = ?1')
    .bind(workspaceId)
    .first<number>('revision'))!;

const named = (id: string, name: string, patch: Partial<Kind> = {}): RecordChange => {
  const change = kind(id);
  return { ...change, value: { ...(change.value as Kind), name, ...patch } };
};
/** As a version from before does it, which does not know that the kinds are shared. */
const storeAlone = ({ workspaceId }: Side, changes: readonly RecordChange[]) =>
  env.DB.batch(writeRecords({ db: env.DB, workspaceId, revision: 1, actor: 'Chrome' }, changes));
/** The user opens the app. */
const open = async (base: string = BASES.main.api) =>
  (await signedInClient({ base })).ask('GET', '/workspace');

const FROM_BEGINNING = '2026-12-30T00:00:00.000Z';
const untouched = { createdAt: FROM_BEGINNING, updatedAt: FROM_BEGINNING };

describe('a kind of connection', () => {
  it('is created and changed in both workspaces, wherever that happens', async () => {
    const sides = [main, draft] as const;
    for (const [here, there] of [sides, sides.toReversed() as [Side, Side]]) {
      const { id } = await here.ask<{ id: string }>('POST', '/connection-kinds', {
        name: 'dựa trên 🙂',
      });
      expect(await namesIn(there)).toEqual(['dựa trên 🙂']);
      await there.ask('PATCH', `/connection-kinds/${id}`, { name: 'builds on', color: 'red' });
      expect(await recordsIn(here, 'relationshipTypes')).toEqual(
        await recordsIn(there, 'relationshipTypes'),
      );
      expect(await namesIn(here)).toEqual(['builds on']);
      await here.ask('DELETE', `/connection-kinds/${id}`);
      expect(await namesIn(there)).toEqual([]);
    }
  });

  it('reaches open tabs of the other workspace like any other change', async () => {
    const { revision, head } = (await findCurrentWorkspace(inSpace(env, 'draft').DB))!;
    await main.store([kind('rlt_uses')]);
    expect(
      await draft.ask(
        'GET',
        `/workspaces/${draft.workspaceId}/changes?revision=${revision}&head=${head}`,
      ),
    ).toMatchObject({
      revision: revision + 1,
      changes: [{ table: 'relationshipTypes', id: 'rlt_uses', value: { name: 'rlt_uses' } }],
    });
  });

  it('leaves the other workspace alone when nothing about kinds has changed', async () => {
    const before = await revisionOf(draft);
    await main.store([concept('cpt_1'), concept('cpt_2')]);
    expect(await revisionOf(draft)).toBe(before);
  });
});

describe('a kind that is deleted', () => {
  beforeEach(async () => {
    await main.store([kind('rlt_uses'), kind('rlt_needs')]);
    await draft.store([
      concept('cpt_a'),
      concept('cpt_b'),
      concept('cpt_c'),
      connection('rel_uses', 'cpt_a', 'cpt_b', 'rlt_uses'),
      connection('rel_needs', 'cpt_a', 'cpt_b', 'rlt_needs'),
      connection('rel_other', 'cpt_b', 'cpt_c', 'rlt_uses'),
      board('brd_1'),
    ]);
    const [stored] = await recordsIn(draft, 'boards');
    const hiddenRelationshipIds = ['rel_uses', 'rel_needs'];
    await draft.store([
      { table: 'boards', id: 'brd_1', value: { ...stored!, hiddenRelationshipIds } },
    ]);
  });
  const before = { rel_uses: 'rlt_uses', rel_needs: 'rlt_needs', rel_other: 'rlt_uses' };
  const hidden = async () => (await recordsIn(draft, 'boards'))[0]!.hiddenRelationshipIds;

  it('makes connections in the other workspace "related to", until it is restored in either', async () => {
    for (const where of [main, draft]) {
      await main.ask('DELETE', '/connection-kinds/rlt_uses');
      expect(await typesIn(draft)).toEqual({
        ...before,
        rel_uses: 'rlt_related',
        rel_other: 'rlt_related',
      });
      const [entry] = await trashOf(where);
      expect(entry).toMatchObject({ items: [{ id: 'rlt_uses' }] });
      await where.ask('POST', `/trash/${entry!.step}/restore`);
      expect(await typesIn(draft)).toEqual(before);
      expect(await namesIn(main)).toEqual(['rlt_needs', 'rlt_uses']);
      expect([await trashOf(main), await trashOf(draft)]).toEqual([[], []]);
    }
  });

  it('can go together with another one, although both concern the same board', async () => {
    await main.store([
      removal('relationshipTypes', 'rlt_uses', 'both'),
      removal('relationshipTypes', 'rlt_needs', 'both'),
    ]);
    // Both say the same now, so one of them is enough.
    expect(Object.keys(await typesIn(draft))).toHaveLength(2);
    expect(await trashOf(draft)).toMatchObject([{ step: 'both', itemCount: 2 }]);
    await main.ask('POST', '/trash/both/restore');
    expect(await typesIn(draft)).toEqual(before);
    expect((await hidden()).toSorted()).toEqual(['rel_needs', 'rel_uses']);
  });

  it('comes back with its present wording, and leaves alone what was changed since', async () => {
    await main.store([removal('relationshipTypes', 'rlt_uses', 's')]);
    const [changed] = (await recordsIn(draft, 'relationships')).filter(
      ({ id }) => id === 'rel_other',
    );
    await draft.store([
      { table: 'relationships', id: 'rel_other', value: { ...changed!, typeId: 'rlt_needs' } },
    ]);
    await main.store([named('rlt_uses', 'uses again')]);
    expect(await typesIn(draft)).toEqual({ ...before, rel_other: 'rlt_needs' });
    expect(await namesIn(draft)).toEqual(['rlt_needs', 'uses again']);
  });
});

it('changes that meet each other in both workspaces are all stored', async () => {
  const names = Array.from({ length: 4 }, (_, index) => `kind ${index}`);
  const answers = await Promise.all(
    names.flatMap((name, index) => {
      const side = index % 2 === 0 ? main : draft;
      return [
        side.ask('POST', '/connection-kinds', { name }),
        side.ask('POST', '/concepts', { title: name }),
      ];
    }),
  );
  expect(answers.filter(({ error }) => error)).toEqual([]);
  expect(await namesIn(main)).toEqual(names);
  expect(await namesIn(draft)).toEqual(names);
});

it('what is saved late, into data that was put aside, stays there', async () => {
  const { revision, head } = (await findCurrentWorkspace(env.DB))!;
  const browser = await signedInClient();
  const { id } = await browser.ask<{ id: string }>('POST', '/workspaces', {});
  await browser.ask('POST', `/workspaces/${id}/activate`, { counts: {} });
  await saveChanges(
    env.DB,
    main.workspaceId,
    {
      since: { revision, head },
      batch: 'late',
      changes: [kind('rlt_late')],
      lost: [],
      late: true,
    },
    'browser',
  );
  expect(await namesIn(main)).toEqual(['rlt_late']);
  expect(await namesIn(draft)).toEqual([]);
});

describe('kinds that are not the same in both workspaces', () => {
  it('come to the other one when the app is opened, in either of them', async () => {
    await storeAlone(main, [named('rlt_1', 'only in main')]);
    await storeAlone(draft, [named('rlt_2', 'only in Draft')]);
    await open(BASES.draft.api);
    for (const side of [main, draft]) {
      expect(await namesIn(side)).toEqual(['only in Draft', 'only in main']);
    }
    const revisions = [await revisionOf(main), await revisionOf(draft)];
    await open();
    expect([await revisionOf(main), await revisionOf(draft)]).toEqual(revisions);
  });

  it('get the wording that was changed last, and the other one is kept for good', async () => {
    const later = { updatedAt: '2026-12-30T10:00:00.000Z' };
    await storeAlone(main, [named('rlt_1', 'from main', later), named('rlt_2', 'old')]);
    await storeAlone(draft, [named('rlt_1', 'older'), named('rlt_2', 'from Draft', later)]);
    await open();
    for (const side of [main, draft]) {
      expect(await namesIn(side)).toEqual(['from Draft', 'from main']);
    }
    const { results } = await env.DB.prepare(
      "SELECT workspace_id AS id, before->>'$.name' AS name FROM changes WHERE kind = 'lost' ORDER BY name",
    ).all();
    expect(results).toEqual([
      { id: main.workspaceId, name: 'old' },
      { id: draft.workspaceId, name: 'older' },
    ]);
  });

  it('ignore what Draft has had from the beginning, unless a connection needs it', async () => {
    await storeAlone(main, [named('rlt_uses', 'dùng', { updatedAt: '2026-12-05T00:00:00.000Z' })]);
    await storeAlone(draft, [
      named('rlt_uses', 'uses', untouched),
      named('rlt_deleted', 'deleted in main', untouched),
      named('rlt_needed', 'needed in Draft', untouched),
      concept('cpt_a'),
      concept('cpt_b'),
      connection('rel_1', 'cpt_a', 'cpt_b', 'rlt_needed'),
    ]);
    await open();
    for (const side of [main, draft]) {
      expect(await namesIn(side)).toEqual(['dùng', 'needed in Draft']);
    }
    expect(await typesIn(draft)).toEqual({ rel_1: 'rlt_needed' });
  });

  it('are made the same before an AI can change one of them', async () => {
    await storeAlone(main, [named('rlt_uses', 'dùng')]);
    await storeAlone(draft, [named('rlt_uses', 'uses', untouched)]);
    await draft.ask('PATCH', '/connection-kinds/rlt_uses', { color: 'red' });
    for (const side of [main, draft]) {
      const stored = await recordsIn(side, 'relationshipTypes');
      expect(stored.find(({ id }) => id === 'rlt_uses')).toMatchObject({
        name: 'dùng',
        color: 'red',
      });
    }
  });

  it('give connections their kind back when a version from before has restored it', async () => {
    await main.store([kind('rlt_uses')]);
    await draft.store([
      concept('cpt_a'),
      concept('cpt_b'),
      connection('rel_1', 'cpt_a', 'cpt_b', 'rlt_uses'),
    ]);
    await main.store([removal('relationshipTypes', 'rlt_uses', 's')]);
    await storeAlone(main, [kind('rlt_uses')]);
    await open();
    expect(await typesIn(draft)).toEqual({ rel_1: 'rlt_uses' });
  });

  it('have nothing to do with the Wiki, even when the database finds it first', async () => {
    const { workspaceId } = await main.startWiki();
    const id = '00000000-0000-4000-8000-000000000000';
    await env.DB.prepare('UPDATE workspaces SET id = ?1 WHERE id = ?2').bind(id, workspaceId).run();
    const revision = await revisionOf({ workspaceId: id });
    await storeAlone(main, [named('rlt_uses', 'uses')]);
    await storeAlone(draft, [named('rlt_needs', 'needs')]);
    await open(BASES.wiki.api);
    expect(await namesIn(main)).toEqual(['uses']);
    await open();
    expect(await namesIn(main)).toEqual(['needs', 'uses']);
    expect(await namesIn(draft)).toEqual(['needs', 'uses']);
    await main.ask('DELETE', '/connection-kinds/rlt_needs');
    expect(await namesIn(draft)).toEqual(['uses']);
    expect(await revisionOf({ workspaceId: id })).toBe(revision);
  });

  it('do not matter to a program that only reads', async () => {
    await storeAlone(main, [kind('rlt_1')]);
    await main.ask('GET', '/workspace');
    expect(await namesIn(draft)).toEqual([]);
  });
});

it('a kind that an AI has made stays when only the other workspace uses it', async () => {
  const ai = await startWriter();
  const kinds = await Promise.all(
    ['used', 'unused'].map((name) => ai.use<{ id: string }>('save_connection_kind', { name })),
  );
  await draft.store([
    concept('cpt_a'),
    concept('cpt_b'),
    connection('rel_1', 'cpt_a', 'cpt_b', kinds[0]!.id),
  ]);
  const { items } = await main.ask<{ items: { id: string }[] }>('GET', '/ai-activity');
  await ai.use('undo_ai_job', { job: items[0]!.id });
  expect(await namesIn(main)).toEqual(['used']);
  expect(await typesIn(draft)).toEqual({ rel_1: kinds[0]!.id });
  const detail = await main.ask<{ items: { title: string; stays: object | null }[] }>(
    'GET',
    `/ai-activity/${items[0]!.id}`,
  );
  expect(detail.items.find(({ title }) => title === 'used')?.stays).toMatchObject({
    because: 'needed',
    neededBy: null,
  });
});
