import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { currentSchemaVersion } from '@/contract';
import { createConcept, createRelationship } from '@/domain';
import { createSession } from '../auth/sessions';
import { deleteForGood } from '../history/purge';
import { readTrash } from '../history/trash';
import { explainDatabaseError } from '../http/errors';
import { changeSettings } from '../settings/settings';
import { edit } from '../shared/edit';
import { withNames } from '../shared/names';
import { all } from '../shared/selection';
import { changeAs } from '../testing/jobs';
import { concept, removal, text } from '../testing/records';
import { startProgram, type Program } from '../testing/program';
import { describeCurrentWorkspace } from '../workspaces/workspaces';
import { openJob } from './jobs';
import { takeBack } from './undo';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const ask = (method: string, path: string, content?: unknown, job = 'Work') =>
  program.ask<{ id: string }>(method, path, content, { 'X-HaoStudy-Job': job });
const rename = (id: string, title: string, job?: string) =>
  ask('PATCH', `/concepts/${id}`, { title }, job);

/** What was noted about the records of a table: which job has made what of what. */
async function notes(table: string, field?: string): Promise<(string | null)[][]> {
  const { results } = await env.DB.prepare(
    `SELECT j.title, n.before, n.after FROM ai_changes n JOIN ai_jobs j ON j.id = n.job_id AND j.workspace_id = n.workspace_id
     WHERE n.table_name = ?1 ORDER BY n.record_id, n.first_revision`,
  )
    .bind(table)
    .all<{ title: string; before: string | null; after: string | null }>();
  const part = (state: string | null) =>
    field && state ? (JSON.parse(state) as Record<string, string>)[field]! : state;
  return results.map(({ title, before, after }) => [title, part(before), part(after)]);
}

describe('what a job has made of a record', () => {
  beforeEach(() => program.store([concept('cpt_a', { title: 'A' })]));

  it('is one note, however often it has changed it', async () => {
    for (let step = 1; step <= 10; step++) await rename('cpt_a', `A${step}`);
    expect(await notes('concepts', 'title')).toEqual([['Work', 'A', 'A10']]);
  });

  it('is kept apart from what the user or another job has done in between', async () => {
    await rename('cpt_a', 'B');
    await program.store([concept('cpt_a', { title: 'His' })]);
    await rename('cpt_a', 'C');
    await rename('cpt_a', 'D', 'Something else');
    await rename('cpt_a', 'E');
    expect(await notes('concepts', 'title')).toEqual([
      ['Work', 'A', 'B'],
      ['Work', 'His', 'C'],
      ['Something else', 'C', 'D'],
      ['Work', 'D', 'E'],
    ]);
  });

  it('is nothing when it has created and deleted it', async () => {
    const { id } = await ask('POST', '/concepts', { title: 'For a moment' });
    await rename(id, 'Not for long');
    await ask('DELETE', `/concepts/${id}`);
    expect(await notes('concepts', 'title')).toEqual([['Work', null, null]]);
  });

  it('goes on when the job puts back what it has deleted itself, and not what somebody else has', async () => {
    const putBack = async () => {
      const { entries } = await readTrash(
        env.DB,
        (await describeCurrentWorkspace(env.DB))!,
        undefined,
      );
      await ask('POST', `/trash/${entries[0]!.step}/restore`);
    };
    await ask('DELETE', '/concepts/cpt_a');
    await putBack();
    await rename('cpt_a', 'B');
    expect(await notes('concepts', 'title')).toEqual([['Work', 'A', 'B']]);
    await ask('DELETE', '/concepts/cpt_a');
    await program.store([concept('cpt_a', { title: 'His' })]);
    await program.store([removal('concepts', 'cpt_a', 'step')]);
    await putBack();
    expect(await notes('concepts', 'title')).toEqual([
      ['Work', 'A', null],
      ['Work', null, 'His'],
    ]);
  });

  it('includes everything that is changed together with it', async () => {
    const { id } = await ask('POST', '/concepts', { title: 'B' });
    const draft = { sourceId: 'cpt_a', targetId: id, typeId: 'rlt_related' };
    await changeAs({ session: program.session, job: 'Work' }, (copy) =>
      createRelationship(copy, draft),
    );
    await ask('DELETE', '/concepts/cpt_a', undefined, 'Clean up');
    const [created, deleted] = await notes('relationships', 'targetId');
    expect(created).toEqual(['Work', null, id]);
    expect(deleted).toEqual(['Clean up', id, null]);
    expect(await notes('concepts', 'title')).toContainEqual(['Clean up', 'A', null]);
  });
});

describe('a text', () => {
  const versions = async () => {
    const { results } = await env.DB.prepare(
      'SELECT CAST(revision AS TEXT) AS revision FROM content_versions v ORDER BY v.revision',
    ).all<{ revision: string }>();
    return results.map(({ revision }) => revision);
  };
  const write = (markdown: string, job?: string) =>
    ask('POST', '/documents/cpt_a/blocks', { markdown }, job);
  const byUser = (content: string) => program.store([text('doc_a', content)]);
  /** As if everything until now had happened so many days ago. */
  const wait = (days: number) => {
    const then = (column: string) => `strftime('%FT%TZ', ${column}, '-${days} days')`;
    return env.DB.prepare(
      `UPDATE content_versions SET written_at = ${then('written_at')}, replaced_at = ${then('replaced_at')}`,
    ).run();
  };
  beforeEach(() =>
    program.store([concept('cpt_a', { documentId: 'doc_a' }), text('doc_a', 'Chữ của tôi 🙂')]),
  );

  it('is noted by the versions before and after, which stay for as long as the note', async () => {
    await write('One');
    await write('Two');
    const [[, before, after]] = (await notes('documents')) as [string[]];
    expect(await versions()).toContain(before);
    await byUser('Mine');
    expect(await versions()).toContain(after);
    // The middle of the day is thinned out, although the AI has written later on the same day.
    for (const job of ['Another', 'Yet another']) await write(job, job);
    await wait(5);
    await byUser('Mine again');
    expect(await versions()).toEqual(expect.arrayContaining([before, after]));
    await env.DB.prepare('DELETE FROM ai_changes').run();
    await write('More');
    expect(await versions()).not.toContain(after);
  });

  it('is not kept once more for each line that the job adds to its own', async () => {
    const markdown = 'Một dòng dài của AI 🤖. '.repeat(40);
    for (let line = 1; line <= 8; line += 1) await write(`${line} ${markdown}`);
    await byUser('Mine, much shorter');
    await write('Goes on');
    await write('And on');
    const [first, second] = (await notes('documents')) as [string[], string[]];
    expect(await versions()).toEqual([first[1], first[2], second[1]]);
  });

  it('that did not exist before has only the version after', async () => {
    const { id } = await ask('POST', '/concepts', { title: 'B' });
    await ask('POST', `/documents/${id}/blocks`, { markdown: 'First' });
    await ask('POST', `/documents/${id}/blocks`, { markdown: 'Second' });
    expect(await notes('documents')).toEqual([['Work', null, expect.stringMatching(/^\d+$/)]]);
  });

  it('that is deleted for good is forgotten, together with its owner and only with it', async () => {
    await program.store([concept('cpt_b')]);
    await write('One');
    await rename('cpt_a', 'Kafka');
    await rename('cpt_b', 'Redis');
    await ask('DELETE', '/concepts/cpt_a');
    const purge = async () => {
      const { id, revision } = (await describeCurrentWorkspace(env.DB))!;
      await deleteForGood(env.DB, id, { until: revision, keep: [] }, 'browser');
    };
    await env.DB.prepare("UPDATE documents SET updated_at = '2026-01-01T00:00:00.000Z'").run();
    await purge();
    expect(await notes('concepts', 'title')).toEqual([['Work', 'cpt_b', 'Redis']]);
    expect(await notes('documents')).toEqual([]);
  });
});

it('settings are noted too, each with the value from before', async () => {
  const set = (settings: Record<string, unknown>, job?: string) =>
    ask('POST', '/settings', { settings }, job);
  await set({ 'preferences.theme': 'dark' });
  await set({ 'preferences.theme': 'light', 'preferences.week': 1 });
  await set({ 'preferences.week': 1 }, 'Nothing new');
  await set({ 'preferences.theme': 'dark' }, 'Something else');
  expect(await notes('settings')).toEqual([
    ['Work', null, '"light"'],
    ['Something else', '"light"', '"dark"'],
    ['Work', null, '1'],
  ]);
});

it('a change that was on its way while the user has undone the job is refused, and says so', async () => {
  const { session } = await createSession(env.DB, 'key', 'Claude');
  const editor = {
    db: env.DB,
    actor: 'key: Claude',
    job: await openJob(env.DB, session, 'Work'),
    expected: null,
    repeatable: null,
  };
  const add = (title: string) =>
    edit(editor, {
      load: [all('choices'), withNames([title])],
      change: (copy) => createConcept(copy, { title }),
    });
  await add('Trước 🙂');
  await takeBack(env.DB, editor.job.id, false, 'browser');
  const [concepts, settings] = await Promise.allSettled([
    add('Sau'),
    changeSettings(editor, { 'preferences.theme': 'dark' }),
  ]);
  for (const { reason } of [concepts, settings] as PromiseRejectedResult[]) {
    expect(explainDatabaseError(reason)).toMatchObject({
      code: 'refused',
      message: expect.stringMatching(/user has undone this job/),
    });
  }
  const { results } = await env.DB.prepare(
    'SELECT title FROM concepts UNION ALL SELECT name FROM settings',
  ).all();
  expect(results).toEqual([]);
});

it('what a version without notes has deleted for good is not brought back', async () => {
  await program.store([concept('cpt_a', { title: 'Bí mật' }), concept('cpt_b', { title: 'Kept' })]);
  await ask('DELETE', '/concepts/cpt_a');
  await ask('DELETE', '/concepts/cpt_b');
  await env.DB.batch([
    env.DB.prepare("UPDATE changes SET before = NULL WHERE record_id = 'cpt_a'"),
    env.DB.prepare('UPDATE workspaces SET tidied_at = NULL'),
  ]);
  await program.store([concept('cpt_c')]);
  expect(await notes('concepts', 'title')).toEqual([['Work', 'Kept', null]]);
});

it('after a year there are no notes any more, and jobs from which nothing came are gone after a day', async () => {
  const { id } = await ask('POST', '/concepts', { title: 'Old' }, 'Old');
  await rename(id, 'New', 'New');
  await rename('cpt_nobody', 'x', 'Refused');
  const age = (title: string, days: number) =>
    env.DB.prepare('UPDATE ai_jobs SET changed_at = ?2 WHERE title = ?1')
      .bind(title, new Date(Date.now() - days * 24 * 60 * 60_000).toISOString())
      .run();
  await age('Old', 366);
  await age('New', 364);
  await age('Refused', 2);
  await env.DB.prepare('UPDATE workspaces SET tidied_at = NULL').run();
  await program.store([concept('cpt_a')]);
  expect(await notes('concepts', 'title')).toEqual([['New', 'Old', 'New']]);
  const { results } = await env.DB.prepare('SELECT title FROM ai_jobs ORDER BY title').all();
  expect(results).toEqual([{ title: 'New' }, { title: 'Old' }]);
});

it('a note says in which data format its records are', async () => {
  await ask('POST', '/concepts', { title: 'A' });
  expect(await env.DB.prepare('SELECT data_version FROM ai_changes').first('data_version')).toBe(
    currentSchemaVersion(),
  );
});
