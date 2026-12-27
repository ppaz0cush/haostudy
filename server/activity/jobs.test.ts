import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { ConceptAnswer } from '../concepts/schema';
import { createSession, type Session } from '../auth/sessions';
import { startProgram, type Program } from '../testing/program';
import { openJob } from './jobs';

let program: Program;
let chatGpt: Session;
let grok: Session;
beforeEach(async () => {
  program = await startProgram();
  ({ session: chatGpt } = await createSession(env.DB, 'key', 'ChatGPT'));
  ({ session: grok } = await createSession(env.DB, 'key', 'Grok'));
});

const open = async (session: Session, name: string) => (await openJob(env.DB, session, name)).id;
const set = (id: string, column: 'changed_at' | 'undone_at', hoursAgo: number) =>
  env.DB.prepare(`UPDATE ai_jobs SET ${column} = ?2 WHERE id = ?1`)
    .bind(id, new Date(Date.now() - hoursAgo * 60 * 60_000).toISOString())
    .run();
const jobs = async () =>
  (
    await env.DB.prepare('SELECT id, title, actor FROM ai_jobs ORDER BY started_at, title').all<{
      id: string;
      title: string;
      actor: string;
    }>()
  ).results;

const WORDS = 'Tóm tắt ghi chú về Kafka 🚀';

it('the same words of an AI belong together, those of another AI do not', async () => {
  const id = await open(chatGpt, WORDS);
  expect(await open(chatGpt, ` ${WORDS}\n`)).toBe(id);
  expect(await open(chatGpt, id)).toBe(id);
  expect(await open(chatGpt, 'Clean up my topics')).not.toBe(id);
  expect(await open(chatGpt, WORDS)).toBe(id);
  // Whatever it was told, nobody goes on with what somebody else is doing.
  const other = await open(grok, id);
  expect(other).not.toBe(id);
  expect(await open(grok, WORDS)).toBe(other);
});

it('what an AI says is one line without anything invisible, which cannot turn the words around it', async () => {
  const hidden = `\u200b${WORDS.replace(' về ', '\n\n về\t')}\u202e\0`;
  expect(await openJob(env.DB, chatGpt, hidden)).toMatchObject({ title: WORDS });
  const nothing = await open(chatGpt, '\u200b \u2066');
  expect(await open(chatGpt, '')).toBe(nothing);
  // Both may have begun in the same millisecond.
  expect((await jobs()).map(({ title }) => title).toSorted()).toEqual(['', WORDS]);
});

it('requests that arrive together find the same job', async () => {
  const ids = await Promise.all(Array.from({ length: 8 }, () => open(chatGpt, WORDS)));
  expect(new Set(ids).size).toBe(1);
  expect(await jobs()).toHaveLength(1);
});

it('after a long pause, or when it was taken back, the same words are a new job', async () => {
  const first = await open(chatGpt, WORDS);
  await set(first, 'changed_at', 1.9);
  expect(await open(chatGpt, WORDS)).toBe(first);
  await set(first, 'changed_at', 2.1);
  const second = await open(chatGpt, first);
  expect(second).not.toBe(first);
  await set(second, 'undone_at', 0);
  const third = await openJob(env.DB, chatGpt, second);
  expect(third).toMatchObject({ title: WORDS });
  expect([first, second]).not.toContain(third.id);
});

it('a request says what it is for in a header, which has to be encoded; the app has no jobs', async () => {
  const add = (title: string, job?: string) =>
    program.ask<ConceptAnswer>(
      'POST',
      '/concepts',
      { title },
      job === undefined ? {} : { 'X-HaoStudy-Job': job },
    );
  await add('Kafka', encodeURIComponent(WORDS));
  await add('Redis', encodeURIComponent(WORDS));
  await add('100% of it', '100% of it');
  await add('Without words');
  await add('Without words, too');
  const [first] = await jobs();
  expect(first).toMatchObject({ actor: 'key: Copilot' });
  expect((await jobs()).map(({ title }) => title).toSorted()).toEqual(
    ['', '100% of it', WORDS].toSorted(),
  );
});
