import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  countConditions,
  drawingOf,
  EMPTY_CONCEPT_FILTER,
  EMPTY_QUESTION_FILTER,
  NO_CONDITIONS,
  type Conditions,
} from '@/domain';
import { currentSchemaVersion, type WorkspaceSnapshot } from '@/contract';
import { openApp, openTab, resetBrowser } from './testing-tabs';

/**
 * One small, complete backup per data version, made by a build of that time. Never edit one: it stands
 * for what users have stored and downloaded. A new version needs one more (docs/database.md). From version 6
 * on, one of them contains the database as well, for `tests/build/migrations.test.ts`.
 */
const FOLDER = `${import.meta.dirname}/earlier-versions`;
const FILES = readdirSync(FOLDER).toSorted();
const backupIn = (file: string) => new Blob([readFileSync(`${FOLDER}/${file}`)]);
const versionOf = (file: string): number => Number(/^version-(\d+)\b/.exec(file)?.[1]);

beforeEach(resetBrowser);

const textsOfItems = (
  documents: WorkspaceSnapshot['documents'],
  { templates, attempts }: WorkspaceSnapshot['collections'],
) => {
  const others = new Set([...templates, ...attempts].map(({ documentId }) => documentId));
  return documents.filter(({ id }) => !others.has(id));
};

const noConditions: Conditions = NO_CONDITIONS;

/** Not those of the pages in the main ones, and not the first ones, which came later. */
const viewsOfKnowledge = ({ savedViews }: WorkspaceSnapshot['collections']) =>
  savedViews.filter(({ id, subpageIds }) => subpageIds.length === 0 && !id.startsWith('viw_all_'));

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
      concept.archivedAt === null ? 'active' : 'archived',
    ]),
    connections: collections.relationships.map(({ sourceId, targetId, typeId, label }) => [
      titles.get(sourceId),
      types.get(typeId),
      titles.get(targetId),
      label,
    ]),
    // Without those that are drawings, which came with version 17.
    boards: collections.boards
      .filter((board) => !drawingOf(board))
      .map(({ id, name, description, hiddenRelationshipIds }) => [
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
    // Without those of boards, which came with version 11.
    views: viewsOfKnowledge(collections)
      .filter(({ scope }) => scope !== 'boards')
      .map(({ name, layout, filter }) => [
        name,
        layout.sorting.map(({ id }) => id).join(),
        layout.groupBy,
        // How the topics are compared and the conditions differ in the version where they were new. They have a test of their own.
        {
          ...filter,
          topicIds: filter.topicIds.map((id) => topics.get(id)),
          topicMatch: 'any',
          advanced: noConditions,
        },
      ]),
    // Without those that every version gets when templates came, and without attempts.
    texts: textsOfItems(documents, collections).map(({ plainText }) =>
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
    ['Redis', 'Data structures in memory', 'solid', 'high', 'Databases,Messaging', 'active'],
    ['Kafka', '', 'editing', 'medium', 'Messaging', 'active'],
    ['Lua', '', 'new', 'medium', '', 'archived'],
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

  it.each(FILES)('%s: a view still shows what it showed', async (file) => {
    const { collections } = await (await openTab()).readBackup(backupIn(file));
    const matches = viewsOfKnowledge(collections).map(({ name, filter }) => [
      name,
      filter.topicMatch,
      'conceptMatch' in filter ? filter.conceptMatch : null,
      countConditions(filter.advanced).active,
    ]);
    expect(matches).toEqual([
      ['To write', versionOf(file) < 9 ? 'any' : 'none', null, 0],
      ['Weak ones', 'any', 'any', versionOf(file) < 10 ? 0 : 2],
      ...(versionOf(file) < 11 ? [] : [['With Kafka', 'any', 'any', 0]]),
    ]);
  });

  it.each(FILES)(
    '%s: a board has the lowest priority until somebody has chosen one',
    async (file) => {
      const { boards } = (await (await openTab()).readBackup(backupIn(file))).collections;
      const graphs = boards.filter((board) => !drawingOf(board));
      expect(graphs.map(({ priority }) => priority)).toEqual([
        versionOf(file) < 15 ? 'low' : 'high',
      ]);
    },
  );

  it.each(FILES)('%s: pages have what was put on them', async (file) => {
    const { collections } = await (await openTab()).readBackup(backupIn(file));
    const { subpages, concepts, questions, boards, savedViews } = collections;
    const names = new Map(subpages.map(({ id, name }) => [id, name]));
    const onPages = (
      records: readonly { title?: string; name?: string; subpageIds: readonly string[] }[],
    ) =>
      records.flatMap(({ title, name, subpageIds }) =>
        subpageIds.length > 0 ? [[title ?? name, ...subpageIds.map((id) => names.get(id))]] : [],
      );
    const tree = subpages
      .map(({ scope, name, parentId }) => [scope, name, names.get(parentId ?? '') ?? null])
      .toSorted((a, b) => (a.join() < b.join() ? -1 : 1));
    const isNew = versionOf(file) >= 12;
    expect(tree).toEqual(
      isNew
        ? [
            ['boards', 'Architecture', null],
            ['concepts', 'Java', null],
            ['concepts', 'Đa luồng', 'Java'],
            ['questions', 'Company A', null],
          ]
        : [],
    );
    expect(onPages(concepts)).toEqual(isNew ? [['Kafka', 'Đa luồng', 'Java']] : []);
    expect(onPages(questions)).toEqual(isNew ? [['Why is Redis fast?', 'Company A']] : []);
    expect(onPages(boards)).toEqual(isNew ? [['Overview', 'Architecture']] : []);
    expect(onPages(savedViews).toSorted((a, b) => (a.join() < b.join() ? -1 : 1))).toEqual(
      isNew
        ? [
            ['About locks', 'Đa luồng'],
            ['All', 'Đa luồng'],
            ...(versionOf(file) >= 13 ? [['Tất cả', 'Company A']] : []),
          ]
        : [],
    );
  });

  it.each(FILES)('%s: a board is a drawing only if it was one', async (file) => {
    const { collections, drawings } = await (await openTab()).readBackup(backupIn(file));
    const drawn = collections.boards.flatMap((board) => {
      const drawing = drawings.find(({ id }) => id === drawingOf(board));
      const { format, plainText } = drawing?.content ?? {};
      return drawing ? [[board.name, board.isMindmap, format, plainText]] : [];
    });
    expect(drawn.toSorted((a, b) => (a.join() < b.join() ? -1 : 1))).toEqual([
      ...(versionOf(file) < 17 ? [] : [['Drawn board', false, 'excalidraw', 'Bộ nhớ đệm 🚀']]),
      ...(versionOf(file) < 20
        ? []
        : [['Sơ đồ tư duy', true, 'mindmap', 'Sơ đồ tư duy\nKafka\nHàng đợi 🚀']]),
    ]);
  });

  it.each(FILES)('%s: concepts are still in their frames', async (file) => {
    const { collections } = await (await openTab()).readBackup(backupIn(file));
    const { boardFrames, boardNodes, concepts } = collections;
    const titles = new Map(concepts.map(({ id, title }) => [id, title]));
    const found = boardFrames.map(({ id, title, color }) => [
      title,
      color,
      ...boardNodes
        .filter(({ frameId }) => frameId === id)
        .map(({ conceptId }) => titles.get(conceptId)),
    ]);
    expect(found).toEqual(versionOf(file) < 16 ? [] : [['Hàng đợi 📨', 'teal', 'Kafka']]);
  });

  it.each(FILES)('%s: a view shows every day until somebody has chosen some', async (file) => {
    const { collections } = await (await openTab()).readBackup(backupIn(file));
    const chosen = collections.savedViews
      .filter(({ filter }) => filter.updated.type !== 'any' || filter.created.type !== 'any')
      .map(({ name, filter }) => [name, filter.updated, filter.created]);
    const days = [
      { type: 'last', days: 30 },
      { type: 'between', from: '2026-01-01', to: null },
    ];
    expect(chosen).toEqual(versionOf(file) < 19 ? [] : [['With Kafka', ...days]]);
  });

  it.each(FILES)('%s: a template has the topics that it was given', async (file) => {
    const { templates, topics } = (await (await openTab()).readBackup(backupIn(file))).collections;
    const names = new Map(topics.map(({ id, name }) => [id, name]));
    const given = templates
      .filter(({ topicIds }) => topicIds.length > 0)
      .map(({ name, topicIds }) => [name, ...topicIds.map((id) => names.get(id))]);
    expect(given).toEqual(
      versionOf(file) < 19 ? [] : [['Design problem', 'Messaging', 'Databases']],
    );
  });

  it.each(FILES)('%s: is stored as completely as it was read', async (file) => {
    const app = await openApp();
    const { missingFiles: _, ...restored } = await app.readBackup(backupIn(file));
    const { snapshot, repairs } = app.fitSnapshot(restored);
    expect(repairs).toEqual([]);
    await app.gateway.replaceAll(snapshot);
    const { missingFiles, ...stored } = await app.gateway.exportAll();
    expect(missingFiles).toEqual([]);
    const byId = <T extends { id: string }>(list: readonly T[]) =>
      list.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    for (const [table, records] of Object.entries(restored.collections)) {
      const found = stored.collections[table as keyof typeof stored.collections];
      expect(byId<{ id: string }>(found)).toEqual(byId<{ id: string }>(records));
    }
    expect(byId(stored.documents)).toEqual(byId(restored.documents));
    expect(byId(stored.drawings)).toEqual(byId(restored.drawings));
    const { files } = outline({ ...restored, attachments: stored.attachments });
    const describeAll = (list: typeof files) => new Set(list.map((entry) => entry.join()));
    expect(describeAll(files)).toEqual(describeAll(EXPECTED.files));
    // Everything passes the checks of a backup made from here on.
    expect((await (await openApp()).createBackup()).problem).toBeNull();
  });
});
