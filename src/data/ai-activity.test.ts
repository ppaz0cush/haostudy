import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markdownToBlocks } from '@/domain';
import { askAsProgram } from './testing-server';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

/** Concepts with a text that is open in this tab, to each of which an AI has added a paragraph. */
async function openWritten(count = 1) {
  const app = await openApp();
  const texts = Array.from({ length: count }, (_, index) => {
    const concept = app.addConcept(`Bộ nhớ đệm ${index}`);
    const own = markdownToBlocks('Một đoạn của tôi 🙂', `own${index}`);
    return { owner: concept.id, id: app.createDocument(concept.id, own, []) };
  });
  await app.persistence.flush();
  for (const { owner } of texts) {
    await askAsProgram('POST', `/documents/${owner}/blocks`, { markdown: 'Của AI: `GET key`' });
  }
  await app.checkNow();
  const [job] = (await app.readAiJobs({})).items;
  const linesOf = (index: number) => app.getCachedDocument(texts[index]!.id)!.plainText.split('\n');
  return { app, job: job!, texts, linesOf };
}

/** He writes at the end of a text, and nothing has saved it yet. */
function type(app: App, id: string, markdown: string) {
  const { blocks } = app.getCachedDocument(id)!;
  app.saveDocument(id, [...blocks, ...markdownToBlocks(markdown, 'typed')], blocks);
}

describe('taking back what an AI has done', () => {
  it('keeps what he has written a moment ago, and shows the rest in the open text at once', async () => {
    const { app, job, texts, linesOf } = await openWritten();
    expect(linesOf(0)).toEqual(['Một đoạn của tôi 🙂', 'Của AI: GET key']);
    type(app, texts[0]!.id, 'Vừa viết xong');

    const done = await app.takeBackAiJob(job.id, 'undo', () => {});
    expect(done).toMatchObject({ changed: 1, stayCount: 0, job: { state: 'undone' } });
    expect(linesOf(0)).toEqual(['Một đoạn của tôi 🙂', 'Vừa viết xong']);

    await app.takeBackAiJob(job.id, 'bring-back', () => {});
    expect(linesOf(0).toSorted()).toEqual(
      ['Một đoạn của tôi 🙂', 'Vừa viết xong', 'Của AI: GET key'].toSorted(),
    );
  });

  it('touches nothing while something of his cannot be saved', async () => {
    const { app, job, texts, linesOf } = await openWritten();
    app.control.fail = true;
    type(app, texts[0]!.id, 'Chưa lưu được');
    await expect(app.takeBackAiJob(job.id, 'undo', () => {})).rejects.toThrow('Not everything');
    expect((await app.gateway.activity.readJob(job.id, 0))!.job.state).toBe('done');
    expect(linesOf(0)).toContain('Của AI: GET key');
  });

  it('shows what was done until the connection broke, and goes on when it is asked again', async () => {
    const { app, job, linesOf } = await openWritten(9);
    const takeBack = app.disturbed.activity.takeBack;
    vi.spyOn(app.disturbed.activity, 'takeBack')
      .mockImplementationOnce(takeBack)
      .mockRejectedValueOnce(new Error('The server is not reachable'));
    const left: number[] = [];
    const undo = () => app.takeBackAiJob(job.id, 'undo', (count) => left.push(count));
    await expect(undo()).rejects.toThrow('not reachable');
    const isUndone = () =>
      Array.from({ length: 9 }, (_, index) => !linesOf(index).includes('Của AI: GET key'));
    expect(new Set(isUndone())).toEqual(new Set([true, false]));

    expect(await undo()).toMatchObject({ stayCount: 0, job: { state: 'undone' } });
    expect(new Set(isUndone())).toEqual(new Set([true]));
    expect(left).toEqual(left.toSorted((a, b) => b - a));
  });

  it('says that there is no such job any more after all data was replaced', async () => {
    const { app, job } = await openWritten();
    await app.gateway.replaceAll(app.emptySnapshot());
    expect(await app.takeBackAiJob(job.id, 'undo', () => {})).toBeNull();
    expect(await app.readAiJob(job.id)).toBeNull();
  });
});
