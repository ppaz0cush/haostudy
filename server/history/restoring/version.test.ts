import { beforeEach, describe, expect, it } from 'vitest';
import type { ContentVersions } from '@/contract';
import { startProgram, type Program } from '../../testing/program';
import { concept, removal, text } from '../../testing/records';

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
      undo: { revision: expect.any(Number) as number, version: answer.version, drawings: [] },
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

  it('is refused when what it belongs to is deleted', async () => {
    await program.store([text('doc_1', 'one'), concept('cpt_1', { documentId: 'doc_1' })]);
    await program.store([text('doc_1', 'two')]);
    await program.store([removal('concepts', 'cpt_1')]);
    const restore = async (id: string) =>
      program.ask('POST', `/documents/${id}/restore`, { revision: await first('documents', id) });
    expect(await restore('doc_1')).toMatchObject({ error: { code: 'inconsistent' } });
  });
});
