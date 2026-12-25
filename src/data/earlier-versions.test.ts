import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_CONCEPT_FILTER, EMPTY_QUESTION_FILTER } from '@/domain';
import type { WorkspaceSnapshot } from './gateway/types';
import { currentSchemaVersion } from './migrations';
import { nextDatabase, openApp, openTab, resetBrowser } from './testing-tabs';
import { isZip, openZip } from './zip';

/**
 * One small, complete backup per data version, made by a build of that time. Never edit one: it stands
 * for what users have stored and downloaded. A new version needs one more; how to make it is described
 * in `.agents/skills/change-data-model`.
 */
const FOLDER = `${import.meta.dirname}/earlier-versions`;
const FILES = readdirSync(FOLDER).toSorted();
const versionOf = (file: string) => Number(/^version-(\d+)\./.exec(file)?.[1]);
const backupIn = (file: string) => new Blob([readFileSync(`${FOLDER}/${file}`)]);

beforeEach(resetBrowser);

/** What the user would miss if it was gone, without what only later versions know. */
const outline = ({ collections, documents, attachments }: WorkspaceSnapshot) => {
  const titles = new Map(
    [...collections.concepts, ...collections.questions].map(({ id, title }) => [id, title]),
  );
  const topics = new Map(collections.topics.map(({ id, name }) => [id, name]));
  const types = new Map(collections.relationshipTypes.map(({ id, name }) => [id, name]));
  return {
    topics: collections.topics.map(({ name, color, fundamentalConceptIds }) => [
      name,
      color,
      ...fundamentalConceptIds.map((id) => titles.get(id)),
    ]),
    concepts: collections.concepts.map((concept) => [
      concept.title,
      concept.description,
      concept.status,
      concept.priority,
      concept.topicIds.map((id) => topics.get(id)).join(),
      concept.references.map(({ url }) => url).join(),
      concept.archivedAt === null ? 'active' : 'archived',
    ]),
    connections: collections.relationships.map(({ sourceId, targetId, typeId, label }) => [
      titles.get(sourceId),
      types.get(typeId),
      titles.get(targetId),
      label,
    ]),
    boards: collections.boards.map(({ id, name, description, hiddenRelationshipIds }) => [
      name,
      description,
      hiddenRelationshipIds.length,
      collections.boardNodes
        .filter(({ boardId }) => boardId === id)
        .map(({ conceptId, x, y, shape }) => [titles.get(conceptId), x, y, shape]),
    ]),
    questions: collections.questions.map((question) => [
      question.title,
      question.priority,
      question.confidence,
      question.reviewCount,
      question.conceptIds.map((id) => titles.get(id)).join(),
      question.archivedAt === null ? 'active' : 'archived',
    ]),
    reviews: collections.questionReviews.map((review) => [
      titles.get(review.questionId),
      review.reviewedAt,
      review.confidence,
      review.previousConfidence,
    ]),
    views: collections.savedViews.map(({ name, layout, filter }) => [
      name,
      layout.sorting.map(({ id }) => id).join(),
      layout.groupBy,
      { ...filter, topicIds: filter.topicIds.map((id) => topics.get(id)) },
    ]),
    texts: documents.map(({ plainText }) =>
      // The caption of a drawing, which version 1 did not have.
      plainText.replace('\nReplication', ''),
    ),
    // The picture of a drawing is made when it is shown for the first time.
    files: attachments
      .filter(({ name }) => name !== 'drawing.svg')
      .map(({ name, mimeType, blob }) => [name, mimeType, blob.size]),
  };
};

const EXPECTED: ReturnType<typeof outline> = {
  topics: [
    ['Databases', 'red', 'Redis'],
    ['Messaging', 'gray'],
  ],
  concepts: [
    [
      'Redis',
      'Data structures in memory',
      'solid',
      'high',
      'Databases,Messaging',
      'https://redis.io/docs',
      'active',
    ],
    ['Kafka', '', 'editing', 'medium', 'Messaging', '', 'active'],
    ['Lua', '', 'new', 'medium', '', '', 'archived'],
  ],
  connections: [
    ['Kafka', 'uses', 'Redis', 'caches in'],
    ['Redis', 'related to', 'Lua', ''],
  ],
  boards: [
    [
      'Overview',
      'How it fits together',
      1,
      [
        ['Redis', 0, 0, 'rounded'],
        ['Kafka', 240, -80, 'ellipse'],
      ],
    ],
  ],
  questions: [
    ['Why is Redis fast?', 'high', 4, 2, 'Redis', 'active'],
    ['How do consumer groups work?', 'medium', null, 0, '', 'archived'],
  ],
  reviews: [
    ['Why is Redis fast?', '2026-01-06T08:00:00.000Z', 2, null],
    ['Why is Redis fast?', '2026-01-09T08:00:00.000Z', 4, 2],
  ],
  views: [
    [
      'To write',
      'title',
      'status',
      { ...EMPTY_CONCEPT_FILTER, statuses: ['editing'], topicIds: ['Messaging'] },
    ],
    ['Weak ones', 'title', null, { ...EMPTY_QUESTION_FILTER, confidences: [0, 1, 2] }],
  ],
  texts: [
    [
      'Redis in one page',
      'Plain, bolditalicunderlinedstruckcoderedmarkedlink',
      'Bullet',
      'Nested bullet',
      'Third',
      'Done',
      'Toggle',
      'Inside',
      'Quoted',
      "return redis.call('GET', KEYS[1])",
      'Below the code',
      'Command | Cost',
      'GET | O(1)',
      'Cluster',
    ].join('\n'),
    'It keeps everything in memory.',
  ],
  files: [
    ['diagram.png', 'image/png', 80],
    ['redis.conf', 'text/plain', 16],
  ],
};

/** The records in a backup exactly as they were written, with their files. */
async function recordsIn(backup: Blob): Promise<Record<string, object[]>> {
  const archive = (await isZip(backup)) ? await openZip(backup) : null;
  const text = await (archive ? await archive.get('data.json')!() : backup).text();
  const { collections, documents, drawings = [], attachments } = JSON.parse(text);
  const bytes = (base64: string) =>
    Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return {
    ...collections,
    documents,
    drawings,
    attachments: await Promise.all(
      attachments.map(async ({ data, path, ...file }: Record<string, string>) => ({
        ...file,
        blob: new Blob([data ? bytes(data) : await archive!.get(path!)!()], {
          type: file.mimeType!,
        }),
      })),
    ),
  };
}

/** The database as the build that made the backup would have left it. */
async function createDatabase(name: string, file: string): Promise<void> {
  const { drawings, ...others } = await recordsIn(backupIn(file));
  const version = versionOf(file);
  const tables: Record<string, object[]> = {
    ...others,
    ...(version > 1 ? { drawings: drawings! } : {}),
    meta: [{ key: 'workspace', id: 'w1', replacedAt: null }],
  };
  const request = indexedDB.open(name, version * 10);
  request.addEventListener('upgradeneeded', () => {
    for (const table of Object.keys(tables)) {
      request.result.createObjectStore(table, { keyPath: table === 'meta' ? 'key' : 'id' });
    }
  });
  await new Promise((resolve, reject) => {
    request.addEventListener('success', resolve);
    request.addEventListener('error', reject);
  });
  const transaction = request.result.transaction(Object.keys(tables), 'readwrite');
  for (const [table, records] of Object.entries(tables)) {
    for (const record of records) transaction.objectStore(table).put(record);
  }
  await new Promise((resolve, reject) => {
    transaction.addEventListener('complete', resolve);
    transaction.addEventListener('error', reject);
  });
  request.result.close();
}

describe('data from earlier versions', () => {
  it('is available as a backup for every version', () => {
    const versions = Array.from({ length: currentSchemaVersion() }, (_, index) => index + 1);
    expect(new Set(FILES.map(versionOf))).toEqual(new Set(versions));
  });

  it.each(FILES)('%s: is restored completely', async (file) => {
    const tab = await openTab();
    const restored = await tab.readBackup(backupIn(file));
    expect(outline(restored)).toEqual(EXPECTED);
    expect(restored.missingFiles).toEqual([]);
  });

  it.each(FILES)('%s: a database is upgraded to the same result', async (file) => {
    const name = nextDatabase();
    await createDatabase(name, file);
    const app = await openApp(name);
    const upgraded = await app.gateway.exportAll();
    const restored = await app.readBackup(backupIn(file));
    expect(upgraded.collections).toEqual(restored.collections);
    expect(upgraded.documents).toEqual(restored.documents);
    expect(upgraded.drawings).toEqual(restored.drawings);
    expect(outline(upgraded)).toEqual(EXPECTED);
    // Everything passes the checks of a backup made from here on.
    expect((await app.createBackup()).problem).toBeNull();
  });
});
