import { beforeAll, expect, it } from 'vitest';
import {
  FOUND_TYPES,
  type FoundItem,
  type RecordChange,
  type TableName,
  type WireRecord,
} from '@/contract';
import {
  containsWords,
  documentToPlainText,
  normalizeText,
  queryWords,
  type DocBlock,
} from '@/domain';
import { NO_TYPE } from '../testing/records';
import { startProgram, type Program } from '../testing/program';
import { prepareAllTexts } from '../testing/search';
import { foldForSearch } from './fold';

const T = '2026-01-02T03:04:05.678Z';
const dates = { createdAt: T, updatedAt: T };
const WORDS = [
  ...`cache Cache-aside data the log event Events E a^b 100% _id it's "it"`.split(' '),
  ...'Đồng bộ dữ liệu Tiếng Việt dong bo œuvre naïve naive Größe żółć Ёлка'.split(' '),
  ...String.raw`Άλφα İstanbul 缓存 \n`.split(' '),
  'Tiếng'.normalize('NFD'),
];

/** Always the same numbers, so that a failure can be repeated. */
let seed = 11;
const upTo = (limit: number) => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed % limit;
};
const words = (count: number) => Array.from({ length: count }, () => WORDS[upTo(WORDS.length)]!);
const text = (most: number) => words(upTo(most + 1)).join(' ');

/** What can be found, with the texts in its document and in the drawings of that. */
interface Item extends Pick<FoundItem, 'type' | 'id' | 'title' | 'description' | 'archivedAt'> {
  texts: string[];
}
const items: Item[] = [];
const records: RecordChange[] = [];
const add = (table: TableName, value: WireRecord) => records.push({ table, id: value.id, value });

function addDocument(index: number, texts: string[]): string | null {
  if (index % 3 === 0) return null;
  const drawings = Array.from({ length: Math.max(0, upTo(5) - 1) }, (_, number) => {
    const id = `drw_${index}_${9 - number}`;
    const plainText = text(3);
    texts.unshift(plainText);
    add('drawings', { id, content: '{}', preview: null, conflicts: '[]', plainText, ...dates });
    return { id: `b${number}`, type: 'drawing', props: { drawingId: id }, children: [] };
  });
  const paragraph = (id: string, content: string, children: DocBlock[] = []): DocBlock => ({
    id,
    type: 'paragraph',
    props: {},
    content: [{ type: 'text', text: content, styles: {} }],
    children,
  });
  // One of them twice, one within another block, and one that is gone.
  const [first] = drawings;
  const gone = { id: 'gone', type: 'drawing', props: { drawingId: 'drw_gone' }, children: [] };
  const blocks = [
    paragraph('about', 'The "drawingId":"drw_1_9"', drawings),
    ...(first ? [first, gone] : []),
    paragraph('text', text(20)),
    paragraph('more', text(20)),
  ];
  const id = `doc_${index}`;
  const plainText = documentToPlainText(blocks);
  texts.unshift(plainText);
  add('documents', {
    id,
    format: 'blocks',
    formatVersion: 1,
    blocks: JSON.stringify(blocks),
    plainText,
    ...dates,
  });
  return id;
}

for (let index = 0; index < 120; index++) {
  const type = FOUND_TYPES[index % FOUND_TYPES.length]!;
  const id = `${type}_${index}`;
  const title = [...words(1), text(3)].join(' ').trim();
  const description = text(4);
  const texts: string[] = [];
  const canBeArchived = type === 'concept' || type === 'question';
  const archivedAt = canBeArchived && upTo(4) === 0 ? T : null;
  items.push({ type, id, title, description, archivedAt, texts });
  const dated = { id, datesSetAt: null, ...dates };
  const studied = {
    ...dated,
    title,
    topicIds: [],
    subpageIds: [],
    status: 'new',
    priority: 'medium',
    archivedAt,
  } as const;
  if (type === 'concept') {
    const documentId = addDocument(index, texts);
    add('concepts', { ...studied, ...NO_TYPE, description, documentId });
  } else if (type === 'question') {
    add('questions', {
      ...studied,
      note: description,
      conceptIds: [],
      difficulty: 'easy',
      answerDocumentId: addDocument(index, texts),
      confidence: null,
      reviewCount: 0,
      lastReviewedAt: null,
    });
  } else if (type === 'topic') {
    const topic = { id, name: title, description, order: index, ...dates };
    add('topics', { ...topic, color: 'gray', parentId: null, fundamentalConceptIds: [] });
  } else {
    // Some of them are drawings.
    const drawingIds = upTo(2) === 0 ? [`drw_board_${index}`] : [];
    for (const drawingId of drawingIds) {
      const plainText = text(4);
      texts.unshift(plainText);
      const empty = { content: '{}', preview: null, conflicts: '[]' };
      add('drawings', { id: drawingId, ...empty, plainText, ...dates });
    }
    add('boards', {
      ...dated,
      name: title,
      description,
      topicIds: [],
      subpageIds: [],
      priority: 'low',
      hiddenRelationshipIds: [],
      drawingIds,
      isMindmap: false,
    });
  }
}

/** The smaller, the better: first the kind of place, then how often the words are there. */
function rankOf({ title, description, texts }: Item, query: string): [number, number] {
  const folded = normalizeText(title);
  const wanted = queryWords(query);
  const phrase = wanted.join(' ');
  if (folded === phrase) return [0, 0];
  if (folded.startsWith(phrase)) return [1, 0];
  if (folded.includes(phrase)) return [2, 0];
  if (containsWords(title, wanted)) return [3, 0];
  const everything = [`${title}\n${description}`, ...texts].map(foldForSearch).join('\n');
  const mentions = everything.split(` ${phrase}`).length - 1;
  if (mentions > 0) return [4, -mentions];
  return [wanted.every((word) => everything.includes(` ${word}`)) ? 5 : 6, 0];
}
const compare = <T extends string | number>(a: T, b: T) => (a < b ? -1 : Number(a > b));

let program: Program;
beforeAll(async () => {
  program = await startProgram();
  await program.store(records);
  await prepareAllTexts();
});

it('finds what has all words, in the order of its rules', async () => {
  let found = 0;
  for (let run = 0; run < 250; run++) {
    const chosen = words(1 + upTo(3)).map((word) => word.slice(0, upTo(3) ? undefined : 2));
    const query = chosen.join(' ');
    const wanted = queryWords(query);
    if (wanted.length === 0) continue;
    const types = FOUND_TYPES.filter(() => upTo(3) > 0);
    const archived = (['any', 'yes', 'no'] as const)[upTo(3)]!;
    const offset = upTo(3) ? 0 : upTo(8);
    const matching = items
      .filter(({ type }) => types.length === 0 || types.includes(type))
      .filter(
        ({ archivedAt }) => archived === 'any' || (archived === 'yes') === (archivedAt !== null),
      )
      .filter(({ title, description, texts }) =>
        containsWords([title, description, ...texts].join('\n'), wanted),
      )
      .map((item) => ({ item, rank: rankOf(item, query) }))
      .toSorted(
        (a, b) =>
          a.rank[0] - b.rank[0] ||
          a.rank[1] - b.rank[1] ||
          compare(normalizeText(a.item.title), normalizeText(b.item.title)) ||
          compare(a.item.id, b.item.id),
      )
      .map(({ item }) => item);
    const parameters = new URLSearchParams({
      query,
      archived,
      offset: String(offset),
      limit: '10',
    });
    if (types.length > 0) parameters.set('types', types.join(','));
    const answer = await program.ask<{ items: FoundItem[]; total: number }>(
      'GET',
      `/search?${parameters.toString()}`,
    );
    const page = matching.slice(offset, offset + 10);
    expect.soft(answer, query).toMatchObject({
      items: page.map(({ texts, ...item }) => {
        const isInText = wanted.some((word) => containsWords(texts.join('\n'), [word]));
        const isInTitle = containsWords(item.title, wanted);
        return {
          ...item,
          foundIn: isInTitle ? 'title' : expect.not.stringMatching('title'),
          excerpt: isInText ? expect.any(String) : null,
          // A drawing that is a board stands in no text.
          blockId: isInText && item.type !== 'board' ? expect.any(String) : null,
        };
      }),
      total: matching.length,
    });
    found += page.length;
  }
  expect(found).toBeGreaterThan(500);
});
