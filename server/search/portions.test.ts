import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FoundPage } from '@/contract';
import { listConcepts } from '../concepts/concepts';
import { conceptQuery } from '../concepts/schema';
import { concept, drawing, question, removal, startSaving, text } from '../testing/records';
import { prepareAllTexts } from '../testing/search';
import { foldForSearch } from './fold';
import { search } from './search';
import { prepareTexts } from './texts';

let user: Awaited<ReturnType<typeof startSaving>>;
beforeEach(async () => {
  user = await startSaving();
});

const PARAGRAPH =
  'Khóa phân tán (distributed lock) giữ một vé trong mười phút 🎟️. Nếu `redis.setnx("ticket-lock")` thất bại, hãy thử lại.\n';
const long = (name: string, letters: number) =>
  `${name}\n${PARAGRAPH.repeat(Math.ceil(letters / PARAGRAPH.length))}The end of ${name}`;

const ask = (query: string, partial?: 'no'): Promise<FoundPage> =>
  search(env.DB, { query, archived: 'any', titles: 'yes', partial, limit: 50, offset: 0 });

/** Everything that the search has, by the name of what it is from. Nothing may be waiting any more. */
async function prepared(): Promise<Record<string, unknown>> {
  await prepareAllTexts();
  const { results } = await env.DB.prepare(
    `SELECT table_name || ' ' || record_id AS name, title, is_archived, document_id, drawing_ids, text FROM search_texts`,
  ).all<{ name: string }>();
  return Object.fromEntries(results.map(({ name, ...row }) => [name, row]));
}

/** The same when all of it is prepared at rest, by nobody else. */
async function preparedAnew(): Promise<Record<string, unknown>> {
  await env.DB.prepare('DELETE FROM search_progress').run();
  return prepared();
}

describe('many long texts at once', () => {
  it('are prepared in portions, and each answer says whether something can be missing', async () => {
    const names = Array.from({ length: 40 }, (_, index) => `note${index}`);
    await user.save([
      ...names.map((name) => text(`doc_${name}`, long(name, 3500))),
      ...names.map((name) => concept(name, { documentId: `doc_${name}` })),
      concept('empty', { title: '' }),
    ]);

    const answers = [await ask('ve muoi phut')];
    while (answers.at(-1)!.isIncomplete) answers.push(await ask('ve muoi phut'));
    const totals = answers.map(({ total }) => total);
    expect(answers.length).toBeGreaterThan(3);
    expect(answers.length).toBeLessThan(8);
    expect(totals.at(-1)).toBe(40);
    expect(totals.filter((total) => total === 40)).toHaveLength(1);
    expect(totals).toEqual(totals.toSorted((a, b) => a - b));
    expect(answers.at(-1)).not.toHaveProperty('isIncomplete');

    expect((await prepared())['documents doc_note7']).toMatchObject({
      text: foldForSearch(long('note7', 3500)),
    });
  });

  it('are only looked through once by whoever wants all or nothing', async () => {
    await user.save(
      Array.from({ length: 12 }, (_, index) =>
        concept(`note${index}`, { description: PARAGRAPH.repeat(100) }),
      ),
    );
    expect(await ask('giu ve', 'no')).toEqual({
      items: [],
      total: 0,
      next: null,
      isIncomplete: true,
    });
    await prepareAllTexts();
    expect((await ask('giu ve', 'no')).total).toBe(12);
  });

  it('are not left out quietly by a list either', async () => {
    const words = conceptQuery.parse({ text: 'giu ve' });
    const description = PARAGRAPH.repeat(100);
    await user.save(
      Array.from({ length: 12 }, (_, index) => concept(`note${index}`, { description })),
    );
    const first = await listConcepts(env.DB, words);
    expect(first).toMatchObject({ isIncomplete: true });
    expect(first.total).toBeLessThan(12);
    // Without words it does not matter.
    expect(await listConcepts(env.DB, conceptQuery.parse({}))).not.toHaveProperty('isIncomplete');
    await prepareAllTexts();
    const last = await listConcepts(env.DB, words);
    expect(last.total).toBe(12);
    expect(last).not.toHaveProperty('isIncomplete');
  });
});

describe('a text that is longer than what one request prepares', () => {
  const count = (content: string, part: string) => content.split(part).length - 1;

  it('is divided between its lines, and nothing is missing or there twice', async () => {
    const lines = Array.from(
      { length: 1500 },
      (_, index) => `Dòng ${index}: 😀 giữ vé số ${index}`,
    );
    lines.splice(700, 0, '', '```', 'const x = a["b-c"];', '```', '');
    await user.save([
      question('long', { title: 'Very long', note: `${lines.join('\n')}${PARAGRAPH.repeat(400)}` }),
    ]);
    expect(await prepareTexts(env.DB)).toBe(false);
    const { text: content, title } = (await prepared())['questions long'] as Record<string, string>;
    expect(title).toBe('very long');
    expect(count(content!, ' very long\n')).toBe(1);
    const missing = lines.filter(
      (line) => line && !content!.includes(foldForSearch(line).split('\n')[0]!),
    );
    expect(missing).toEqual([]);
    for (let index = 0; index < 1500; index++)
      expect(count(content!, ` dong ${index}: `), `line ${index}`).toBe(1);
    expect(count(content!, ' ve trong muoi phut ')).toBe(400);
    expect((await ask('"b-c"')).total).toBe(1);
  });

  it('is divided between its words when it has no lines, and somewhere when it has no words', async () => {
    const words = Array.from({ length: 9000 }, (_, index) => `từ${index}🎫`);
    await user.save([
      text('words', words.join(' ')),
      text('letters', 'x'.repeat(90_000)),
      concept('one', { documentId: 'words' }),
    ]);
    const all = await prepared();
    const { text: content } = all['documents words'] as { text: string };
    for (const [index] of words.entries())
      expect(count(content, ` tu${index}🎫`), `word ${index}`).toBe(1);
    const { text: letters } = all['documents letters'] as { text: string };
    expect(count(letters, 'x')).toBe(90_000);
    expect((await ask('tu8999')).total).toBe(1);
  });
});

describe('while a request prepares its portion', () => {
  /** What happens between reading the texts and storing them, which is when somebody else can have changed everything. */
  const interrupted = (meanwhile: () => Promise<unknown>): D1Database => {
    let batches = 0;
    const batch = async <T>(statements: D1PreparedStatement[]) => {
      if (++batches === 2) await meanwhile();
      return env.DB.batch<T>(statements);
    };
    return { prepare: env.DB.prepare.bind(env.DB), batch } as unknown as D1Database;
  };

  const records = () => [
    concept('a', { description: 'Overselling' }),
    concept('b', { documentId: 'long' }),
    text('long', long('long', 90_000)),
    text('other', long('other', 30_000)),
    drawing('drw'),
  ];

  it.each<[string, () => Promise<unknown>]>([
    ['another search does the same', () => prepareTexts(env.DB)],
    ['another search does all of it', prepareAllTexts],
    [
      'the user changes the texts',
      () =>
        user.save([
          concept('a', { description: 'Undersellin', archivedAt: '2026-01-02T03:04:05.678Z' }),
          text('long', long('gnol', 90_000), ['drw']),
          removal('documents', 'other'),
        ]),
    ],
    [
      'the user changes the texts, and another search prepares them',
      async () => {
        await user.save([
          concept('a', { description: 'Undersellin' }),
          text('long', long('gnol', 90_000)),
          removal('drawings', 'drw'),
        ]);
        await prepareTexts(env.DB);
      },
    ],
    [
      'another search begins anew',
      async () => {
        await env.DB.prepare('UPDATE search_progress SET form = 0').run();
        await prepareTexts(env.DB);
      },
    ],
  ])('%s, and in the end everything is right', async (_, meanwhile) => {
    // At the first text, and in the middle of the long one.
    for (const earlier of [0, 1, 2]) {
      await user.save(records());
      for (let round = 0; round < earlier; round++) await prepareTexts(env.DB);
      await prepareTexts(interrupted(meanwhile));
      const result = await prepared();
      expect(Object.keys(result).length).toBeGreaterThan(3);
      expect(result).toEqual(await preparedAnew());
    }
  });

  it('many others can do so at once', async () => {
    await user.save(records());
    await Promise.all(Array.from({ length: 6 }, prepareAllTexts));
    expect(await prepared()).toEqual(await preparedAnew());
  });
});
