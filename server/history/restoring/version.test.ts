import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ContentVersions } from '@/contract';
import { ONE_OF_EACH } from '../../testing/one-of-each';
import { startProgram, type Program } from '../../testing/program';
import { attempt, concept, drawing, question, removal, text } from '../../testing/records';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const versions = (table: string, id: string) =>
  program.ask<ContentVersions>(
    'GET',
    `/workspaces/${program.workspaceId}/records/${table}/${id}/versions`,
  );
/** The revision with which the oldest version was saved. */
const first = async (table: string, id: string) =>
  (await versions(table, id)).earlier.at(-1)!.revision;

const CODE = '# Sơ đồ 🧭\n\n```sql\nSELECT 1 < 2;\n```\n';

describe('an earlier version of a text', () => {
  const read = async (id: string) =>
    (await program.ask<{ markdown: string }>('GET', `/documents/${id}`)).markdown;

  /** Each time for something else, so that every text is a version. */
  const rewrite = async (id: string, markdown: string) => {
    const { version } = await program.ask<{ version: string }>('GET', `/documents/${id}`);
    const answer = await program.ask(
      'PUT',
      `/documents/${id}`,
      { markdown },
      { 'If-Match': `"${version}"`, 'X-HaoStudy-Job': crypto.randomUUID() },
    );
    expect(answer.error).toBeUndefined();
  };

  it('comes back exactly, and the present one becomes a version', async () => {
    const id = await program.create('/concepts', { title: 'Kafka', document: { markdown: CODE } });
    const { id: documentId } = await program.ask<{ id: string }>('GET', `/documents/${id}`);
    await rewrite(id, 'Mới 🔥');
    const revision = await first('documents', documentId);

    const answer = await program.ask('POST', `/documents/${id}/restore`, { revision });
    expect(answer).toEqual({
      id: documentId,
      version: expect.any(String) as string,
      owner: { type: 'concept', id, title: 'Kafka' },
    });
    expect(await read(id)).toBe(CODE);
    expect((await program.ask('GET', '/search?query=SELECT')).total).toBe(1);

    const { earlier } = await versions('documents', documentId);
    expect(earlier).toHaveLength(2);
    await program.ask('POST', `/documents/${documentId}/restore`, {
      revision: earlier[0]!.revision,
    });
    expect(await read(id)).toBe('Mới 🔥\n');
    await program.ask('POST', `/documents/${id}/restore`, { revision });
    expect((await versions('documents', documentId)).earlier).toHaveLength(4);
  });

  it('can be an empty or a very long one', async () => {
    const long = 'Dữ liệu 🗄️ '.repeat(20_000).trim();
    const id = await program.create('/concepts', { title: 'Long', document: { markdown: long } });
    await rewrite(id, '');
    await rewrite(id, 'short');
    const { id: documentId } = await program.ask<{ id: string }>('GET', `/documents/${id}`);
    const { earlier } = await versions('documents', documentId);
    const [empty, full] = earlier;
    await program.ask('POST', `/documents/${id}/restore`, { revision: empty!.revision });
    expect((await read(id)).trim()).toBe('');
    await program.ask('POST', `/documents/${id}/restore`, { revision: full!.revision });
    expect(await read(id)).toBe(`${long}\n`);
  });

  it('is refused when it is the present one, unknown, or older than what the program has read', async () => {
    const id = await program.create('/concepts', { title: 'Kafka', document: { markdown: 'one' } });
    const { id: documentId, version } = await program.ask<{ id: string; version: string }>(
      'GET',
      `/documents/${id}`,
    );
    await rewrite(id, 'two');
    const path = `/documents/${id}/restore`;
    const { current, earlier } = await versions('documents', documentId);
    expect(await program.ask('POST', path, { revision: current!.revision })).toMatchObject({
      error: { code: 'bad_request', message: expect.stringContaining('present') },
    });
    expect(await program.ask('POST', path, { revision: 9_999 })).toMatchObject({
      error: { code: 'not_found' },
    });
    expect(await program.ask('POST', '/documents/nothing/restore', { revision: 1 })).toMatchObject({
      error: { code: 'not_found' },
    });
    const choice = { revision: earlier[0]!.revision };
    expect(await program.ask('POST', path, choice, { 'If-Match': `"${version}"` })).toMatchObject({
      error: { code: 'changed_meanwhile' },
    });
    expect(await read(id)).toBe('two\n');
  });

  it('is refused when what it belongs to is deleted, or when it is practice', async () => {
    await program.store([
      text('doc_1', 'one'),
      concept('cpt_1', { documentId: 'doc_1' }),
      question('qst_1'),
      text('doc_atm', 'one'),
      attempt('atm_1', { questionId: 'qst_1', documentId: 'doc_atm' }),
    ]);
    await program.store([text('doc_1', 'two'), text('doc_atm', 'two')]);
    await program.store([removal('concepts', 'cpt_1')]);
    const restore = async (id: string) =>
      program.ask('POST', `/documents/${id}/restore`, { revision: await first('documents', id) });
    expect(await restore('doc_1')).toMatchObject({ error: { code: 'inconsistent' } });
    expect(await restore('doc_atm')).toMatchObject({ error: { code: 'forbidden' } });
  });
});

describe('an earlier version of a drawing', () => {
  const [old, now] = ['{"elements":[{"id":"cũ 🎨"}]}', '{"elements":[]}'];
  const later = '2026-05-01T00:00:00.000Z';
  const picture = ONE_OF_EACH.attachments;
  const read = () =>
    env.DB.prepare('SELECT content, preview, plain_text AS words FROM drawings WHERE id = ?1')
      .bind('drw_1')
      .first();

  it('comes back without the picture of the present one', async () => {
    await env.DB.prepare("INSERT INTO files (sha256, size, stored_at) VALUES (?1, 11, '')")
      .bind(picture.sha256)
      .run();
    await program.store([
      drawing('drw_1', old),
      text('doc_1', 'words', ['drw_1']),
      concept('cpt_1', { documentId: 'doc_1' }),
      { table: 'attachments', id: picture.id, value: picture },
    ]);
    const { value } = drawing('drw_1', now, later);
    await program.store([
      {
        table: 'drawings',
        id: 'drw_1',
        value: {
          ...value!,
          plainText: 'now',
          preview: { attachmentId: picture.id, width: 10, height: 10 },
        } as never,
      },
    ]);
    const revision = await first('drawings', 'drw_1');
    expect(await program.ask('POST', '/drawings/drw_1/restore', { revision })).toEqual({
      id: 'drw_1',
      version: expect.any(String) as string,
      owner: null,
    });
    expect(await read()).toEqual({ content: old, preview: null, words: 'drw_1' });
    expect(await env.DB.prepare('SELECT id FROM attachments').first()).toBeNull();
    expect((await versions('drawings', 'drw_1')).earlier).toHaveLength(2);
  });

  it('is refused for one of an attempt', async () => {
    await program.store([
      drawing('drw_1', old),
      text('doc_atm', 'words', ['drw_1']),
      question('qst_1'),
      attempt('atm_1', { questionId: 'qst_1', documentId: 'doc_atm' }),
    ]);
    await program.store([drawing('drw_1', now, later)]);
    const revision = await first('drawings', 'drw_1');
    expect(await program.ask('POST', '/drawings/drw_1/restore', { revision })).toMatchObject({
      error: { code: 'forbidden' },
    });
    expect(await read()).toMatchObject({ content: now });
  });
});
