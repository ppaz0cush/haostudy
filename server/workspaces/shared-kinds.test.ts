import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange, TrashPage, WireRecords } from '@/contract';
import { BASES, STARTING_RECORDS } from '@/domain';
import { writeRecords } from '../records/write';
import { signedInClient } from '../testing/client';
import { startProgram, type Program } from '../testing/program';
import { concept, connection, kind, removal } from '../testing/records';
import { saveChanges } from './save';
import { inSpace } from './spaces';
import { findCurrentWorkspace } from './workspaces';

type Kind = WireRecords['relationshipTypes'];
type Side = Pick<Program, 'ask' | 'workspaceId' | 'store'>;

let tech: Program;
let life: Side;
beforeEach(async () => {
  tech = await startProgram();
  life = await tech.startLife();
});

const recordsIn = async <K extends 'relationshipTypes' | 'relationships'>(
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
/** As it was for a day, when the kinds were separate, and as a backup does it. */
const storeAlone = ({ workspaceId }: Side, changes: readonly RecordChange[]) =>
  env.DB.batch(writeRecords({ db: env.DB, workspaceId, revision: 1, actor: 'Chrome' }, changes));
/** The user opens the app. */
const open = async (base: string = BASES.tech.api) =>
  (await signedInClient({ base })).ask('GET', '/workspace');
/** He brings back a deleted kind in the app, which knows nothing of the other workspace. */
const bringBack = async (side: Side, id: string, lineIds: readonly string[] = []) => {
  const lines = (await recordsIn(side, 'relationships')).filter((line) =>
    lineIds.includes(line.id),
  );
  await side.store([
    kind(id),
    ...lines.map((line) => ({
      table: 'relationships' as const,
      id: line.id,
      value: { ...line, typeId: id },
    })),
  ]);
};

describe('a kind of line', () => {
  it('is created, changed and deleted in both workspaces, wherever that happens', async () => {
    const sides = [tech, life] as const;
    for (const [here, there] of [sides, sides.toReversed() as [Side, Side]]) {
      await here.store([named('rlt_1', 'dựa trên 🙂')]);
      expect(await namesIn(there)).toEqual(['dựa trên 🙂']);
      await there.store([named('rlt_1', 'builds on', { color: 'red', line: 'dashed', order: 7 })]);
      expect(await recordsIn(here, 'relationshipTypes')).toEqual(
        await recordsIn(there, 'relationshipTypes'),
      );
      expect(await namesIn(here)).toEqual(['builds on']);
      await here.store([removal('relationshipTypes', 'rlt_1')]);
      expect(await namesIn(there)).toEqual([]);
    }
  });

  it('reaches open tabs of the other workspace like any other change', async () => {
    const { revision, head } = (await findCurrentWorkspace(inSpace(env, 'life').DB))!;
    await tech.store([kind('rlt_uses')]);
    expect(
      await life.ask(
        'GET',
        `/workspaces/${life.workspaceId}/changes?revision=${revision}&head=${head}`,
      ),
    ).toMatchObject({
      revision: revision + 1,
      changes: [{ table: 'relationshipTypes', id: 'rlt_uses', value: { name: 'rlt_uses' } }],
    });
  });

  it('leaves the other workspace alone when nothing about kinds has changed', async () => {
    const before = await revisionOf(life);
    await tech.store([concept('cpt_1'), concept('cpt_2')]);
    expect(await revisionOf(life)).toBe(before);
  });

  it('is only in Tech when it is about questions', async () => {
    const before = await revisionOf(life);
    await tech.store([named('rlt_asks-about', 'asks about')]);
    await open();
    expect(await namesIn(tech)).toEqual(['asks about']);
    expect(await namesIn(life)).toEqual([]);
    await expect(life.store([named('rlt_asks-about', 'asks about')])).rejects.toThrow(
      'nothing in it is practiced',
    );
    expect(await revisionOf(life)).toBe(before);
  });
});

describe('a kind that is deleted', () => {
  const before = { rel_uses: 'rlt_uses', rel_needs: 'rlt_needs', rel_other: 'rlt_uses' };
  beforeEach(async () => {
    await tech.store([kind('rlt_uses'), kind('rlt_needs')]);
    await life.store([
      concept('cpt_a'),
      concept('cpt_b'),
      concept('cpt_c'),
      connection('rel_uses', 'cpt_a', 'cpt_b', 'rlt_uses'),
      connection('rel_needs', 'cpt_a', 'cpt_b', 'rlt_needs'),
      connection('rel_other', 'cpt_b', 'cpt_c', 'rlt_uses'),
    ]);
  });

  it('makes lines in the other workspace "related to", until it is brought back in either', async () => {
    for (const where of [tech, life]) {
      await tech.store([removal('relationshipTypes', 'rlt_uses')]);
      expect(await typesIn(life)).toEqual({
        ...before,
        rel_uses: 'rlt_related',
        rel_other: 'rlt_related',
      });
      for (const side of [tech, life]) {
        expect(await trashOf(side)).toMatchObject([{ items: [{ id: 'rlt_uses' }] }]);
      }
      await bringBack(where, 'rlt_uses', where === life ? ['rel_uses', 'rel_other'] : []);
      expect(await typesIn(life)).toEqual(before);
      expect(await namesIn(tech)).toEqual(['rlt_needs', 'rlt_uses']);
      expect([await trashOf(tech), await trashOf(life)]).toEqual([[], []]);
    }
  });

  it('can go together with another one, although lines say the same then', async () => {
    await tech.store([
      removal('relationshipTypes', 'rlt_uses', 'both'),
      removal('relationshipTypes', 'rlt_needs', 'both'),
    ]);
    // One of the two between the same concepts is enough now.
    expect(Object.keys(await typesIn(life))).toHaveLength(2);
    expect(await trashOf(life)).toMatchObject([{ step: 'both', itemCount: 2 }]);
    await tech.store([kind('rlt_uses'), kind('rlt_needs')]);
    expect(await typesIn(life)).toEqual(before);
  });

  it('comes back with its present wording, and leaves alone what was changed since', async () => {
    await tech.store([removal('relationshipTypes', 'rlt_uses', 's')]);
    const changed = (await recordsIn(life, 'relationships')).find(({ id }) => id === 'rel_other')!;
    await life.store([
      { table: 'relationships', id: 'rel_other', value: { ...changed, typeId: 'rlt_needs' } },
    ]);
    await tech.store([named('rlt_uses', 'uses again')]);
    expect(await typesIn(life)).toEqual({ ...before, rel_other: 'rlt_needs' });
    expect(await namesIn(life)).toEqual(['rlt_needs', 'uses again']);
  });

  it('takes no words away that he has written on a line', async () => {
    const line = (await recordsIn(life, 'relationships')).find(({ id }) => id === 'rel_other')!;
    const words = { label: 'cần để chạy 🏃', note: 'Only at **night**' };
    await life.store([{ table: 'relationships', id: 'rel_other', value: { ...line, ...words } }]);
    const now = async () =>
      (await recordsIn(life, 'relationships')).find(({ id }) => id === 'rel_other');
    await tech.store([removal('relationshipTypes', 'rlt_uses')]);
    expect(await now()).toMatchObject({ ...words, typeId: 'rlt_related' });
    await tech.store([kind('rlt_uses')]);
    expect(await now()).toMatchObject({ ...words, typeId: 'rlt_uses' });
  });
});

it('changes that meet each other in both workspaces are all stored', async () => {
  const names = Array.from({ length: 4 }, (_, index) => `kind ${index}`);
  const untilStored = async (side: Side, change: RecordChange) => {
    for (;;) {
      const error: unknown = await side.store([change]).then(
        () => null,
        (reason: unknown) => reason,
      );
      if (!error) return;
      // The app merges then, and sends it again.
      expect(error).toMatchObject({ code: 'behind' });
    }
  };
  await Promise.all(
    names.flatMap((name, index) => {
      const side = index % 2 === 0 ? tech : life;
      return [
        untilStored(side, named(`rlt_${index}`, name)),
        side.ask('POST', '/concepts', { title: name }),
      ];
    }),
  );
  expect(await namesIn(tech)).toEqual(names);
  expect(await namesIn(life)).toEqual(names);
});

it('what is saved late, into data that was put aside, stays there', async () => {
  const { revision, head } = (await findCurrentWorkspace(env.DB))!;
  const browser = await signedInClient();
  const { id } = await browser.ask<{ id: string }>('POST', '/workspaces', {});
  await browser.ask('POST', `/workspaces/${id}/activate`, { counts: {} });
  await saveChanges(
    env.DB,
    tech.workspaceId,
    {
      since: { revision, head },
      batch: 'late',
      changes: [kind('rlt_late')],
      lost: [],
      late: true,
    },
    'browser',
  );
  expect(await namesIn(tech)).toEqual(['rlt_late']);
  expect(await namesIn(life)).toEqual([]);
});

describe('kinds that are not the same in both workspaces', () => {
  it('come to the other one when the app is opened, in either of them', async () => {
    await storeAlone(tech, [named('rlt_1', 'only in Tech')]);
    await storeAlone(life, [named('rlt_2', 'only in Life')]);
    await open(BASES.life.api);
    for (const side of [tech, life]) {
      expect(await namesIn(side)).toEqual(['only in Life', 'only in Tech']);
    }
    const revisions = [await revisionOf(tech), await revisionOf(life)];
    await open();
    expect([await revisionOf(tech), await revisionOf(life)]).toEqual(revisions);
  });

  it('get the wording that was changed last, and the other one is kept for good', async () => {
    const later = { updatedAt: '2026-12-30T10:00:00.000Z' };
    await storeAlone(tech, [named('rlt_1', 'from Tech', later), named('rlt_2', 'old')]);
    await storeAlone(life, [named('rlt_1', 'older'), named('rlt_2', 'from Life', later)]);
    await open();
    for (const side of [tech, life]) {
      expect(await namesIn(side)).toEqual(['from Life', 'from Tech']);
    }
    const { results } = await env.DB.prepare(
      "SELECT workspace_id AS id, before->>'$.name' AS name FROM changes WHERE kind = 'lost' ORDER BY name",
    ).all();
    expect(results).toEqual([
      { id: tech.workspaceId, name: 'old' },
      { id: life.workspaceId, name: 'older' },
    ]);
  });

  it('keep what he has changed, and not what was there from the beginning', async () => {
    const uses = STARTING_RECORDS.tech.relationshipTypes.find(({ id }) => id === 'rlt_uses')!;
    await storeAlone(tech, [{ table: 'relationshipTypes', id: uses.id, value: uses }]);
    // Before the date that all of those have.
    await storeAlone(life, [named('rlt_uses', 'dùng')]);
    await open();
    for (const side of [tech, life]) expect(await namesIn(side)).toEqual(['dùng']);
  });

  it('get the order that was chosen last, although the date of a kind does not say that', async () => {
    await tech.store([named('rlt_1', 'one', { order: 1 })]);
    await life.store([named('rlt_1', 'one', { order: 5 })]);
    await storeAlone(tech, [named('rlt_1', 'one', { order: 1 })]);
    await env.DB.prepare('DELETE FROM changes WHERE workspace_id = ?1')
      .bind(tech.workspaceId)
      .run();
    await open();
    for (const side of [tech, life]) {
      const stored = await recordsIn(side, 'relationshipTypes');
      expect(stored.find(({ id }) => id === 'rlt_1')).toMatchObject({ order: 5 });
    }
  });

  it('are made the same before one of them is changed, so that nothing unseen is replaced', async () => {
    await storeAlone(tech, [named('rlt_uses', 'dùng', { updatedAt: '2026-12-30T10:00:00.000Z' })]);
    await storeAlone(life, [named('rlt_uses', 'uses')]);
    const red = named('rlt_uses', 'uses', { color: 'red' });
    await expect(life.store([red])).rejects.toMatchObject({ code: 'behind' });
    for (const side of [tech, life]) expect(await namesIn(side)).toEqual(['dùng']);
  });

  it('give lines their kind back when a backup of the other one brings it', async () => {
    await tech.store([kind('rlt_uses')]);
    await life.store([
      concept('cpt_a'),
      concept('cpt_b'),
      connection('rel_1', 'cpt_a', 'cpt_b', 'rlt_uses'),
    ]);
    await tech.store([removal('relationshipTypes', 'rlt_uses', 's')]);
    await storeAlone(tech, [kind('rlt_uses')]);
    await open();
    expect(await typesIn(life)).toEqual({ rel_1: 'rlt_uses' });
  });

  it('do not matter to a program that only reads', async () => {
    await storeAlone(tech, [kind('rlt_1')]);
    await tech.ask('GET', '/workspace');
    expect(await namesIn(life)).toEqual([]);
  });
});
