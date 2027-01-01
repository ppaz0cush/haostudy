import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  isContentTable,
  PARENTS_FIRST,
  type TableName,
  type WireRecord,
  type WireRecords,
} from '@/contract';
import { COLLECTION_NAMES, EMPTY_TABLE_FILTER, FIRST_LAYOUT, REFERENCES } from '@/domain';
import { resetDatabase } from '../testing/database';
import { DEFINITIONS } from './definitions';
import { SQL } from './statements';
import { MAX_PARAMETER_BYTES, pack, putLists, putRecords, toJsonLists } from './write';

const db = env.DB;
const T1 = '2026-01-02T03:04:05.678Z';
const T2 = '2026-02-03T04:05:06.789Z';
/** Everything that has ever broken a string on its way: quotes, control characters, emoji, HTML, whitespace. */
const NASTY = `  "double" 'single' \`tick\` \\ back\\slash\\n\r\n\ttab \u0000 null \u0007 bell 😀 👩‍👩‍👧 é e\u0301 \u200b \u2028 <b>&amp;</b> %s $1 ?1 --; {{x}}  `;

const RECORDS: { [K in TableName]: WireRecords[K] } = {
  attachments: {
    id: 'att_1',
    name: NASTY,
    mimeType: 'image/png',
    size: 12345,
    sha256: 'a'.repeat(64),
    createdAt: T1,
  },
  drawings: {
    id: 'drw_1',
    content: JSON.stringify({
      scene: { b: [1, 2.5, -0.1, 1e21, null, true], a: { nested: NASTY }, 'odd "key"': '\ud800' },
    }),
    preview: { attachmentId: 'att_1', width: 100.25, height: 50, contentKey: 'x-y-z' },
    conflicts: '[]',
    plainText: NASTY,
    createdAt: T1,
    updatedAt: T2,
  },
  documents: {
    id: 'doc_1',
    format: 'blocks',
    formatVersion: 1,
    blocks: JSON.stringify([{ id: 'b1', type: 'futureBlock', content: [NASTY, '\udc00'] }]),
    plainText: NASTY,
    createdAt: T1,
    updatedAt: T2,
  },
  topics: {
    id: 'top_1',
    name: NASTY,
    description: '',
    color: 'red',
    parentId: 'top_2',
    fundamentalConceptIds: ['cpt_2', 'cpt_1'],
    order: 1.5,
    createdAt: T1,
    updatedAt: T2,
  },
  relationshipTypes: {
    id: 'rlt_1',
    name: 'uses',
    inverseName: 'used by',
    directed: true,
    color: 'blue',
    line: 'dashed',
    order: 0,
    createdAt: T1,
    updatedAt: T2,
  },
  subpages: {
    id: 'sub_1',
    scope: 'concepts',
    parentId: 'sub_1',
    name: NASTY,
    order: 2.5,
    createdAt: T1,
    updatedAt: T2,
  },
  concepts: {
    id: 'cpt_1',
    title: NASTY,
    description: NASTY,
    topicIds: ['top_2', 'top_1'],
    subpageIds: ['sub_1'],
    status: 'learning',
    priority: 'high',
    documentId: 'doc_1',
    archivedAt: T2,
    typeId: 'cho_1',
    missed: NASTY,
    lastResult: 'no',
    practicedAt: T1,
    practiceCount: 3,
    values: { fld_1: ['cho_1'], fld_2: NASTY, fld_3: 0.1 },
    createdAt: T1,
    updatedAt: T2,
    datesSetAt: null,
  },
  relationships: {
    id: 'rel_1',
    sourceId: 'cpt_1',
    targetId: 'cpt_2',
    typeId: 'rlt_1',
    directed: false,
    label: NASTY,
    note: NASTY,
    createdAt: T1,
    updatedAt: T2,
  },
  boards: {
    id: 'brd_1',
    name: NASTY,
    description: '',
    subpageIds: ['sub_1'],
    topicIds: ['top_1'],
    priority: 'high',
    hiddenRelationshipIds: ['rel_1'],
    drawingIds: ['drw_1'],
    isMindmap: false,
    createdAt: T1,
    updatedAt: T2,
    datesSetAt: T2,
  },
  boardFrames: {
    id: 'frm_1',
    boardId: 'brd_1',
    title: NASTY,
    color: 'teal',
    x: -500.25,
    y: -10,
    width: 480,
    height: 320.5,
    createdAt: T1,
    updatedAt: T2,
  },
  boardNodes: {
    id: 'nod_1',
    boardId: 'brd_1',
    conceptId: 'cpt_1',
    x: -417.3333333333333,
    y: 0.1,
    width: 160,
    height: 42,
    shape: 'pill',
    color: null,
    frameId: 'frm_1',
    createdAt: T1,
    updatedAt: T2,
  },
  questions: {
    id: 'qst_1',
    title: NASTY,
    note: NASTY,
    answerDocumentId: null,
    subpageIds: ['sub_1'],
    topicIds: [],
    conceptIds: ['cpt_2', 'cpt_1'],
    status: 'new',
    priority: 'low',
    difficulty: 'hard',
    confidence: 3,
    lastReviewedAt: T2,
    reviewCount: 2,
    archivedAt: null,
    createdAt: T1,
    updatedAt: T2,
    datesSetAt: null,
  },
  questionReviews: {
    id: 'rev_1',
    questionId: 'qst_1',
    reviewedAt: T2,
    confidence: 3,
    previousConfidence: null,
  },
  attempts: {
    id: 'atm_1',
    questionId: 'qst_1',
    documentId: null,
    reviewId: 'rev_1',
    plannedMinutes: 45,
    seconds: 2460,
    createdAt: T1,
    updatedAt: T2,
  },
  savedViews: {
    id: 'viw_1',
    scope: 'concepts',
    name: NASTY,
    filter: {
      text: NASTY,
      topicIds: [],
      topicMatch: 'empty',
      statuses: ['new'],
      priorities: [],
      document: 'any',
      connections: 'any',
      updated: { type: 'last', days: 7 },
      created: { type: 'between', from: '2026-01-02', to: null },
      archived: false,
      advanced: {
        combinator: 'or',
        rules: [
          { field: 'words', operator: 'none', value: [NASTY], muted: true },
          {
            combinator: 'and',
            rules: [{ field: 'topics', operator: 'any', value: ['top_1'], muted: false }],
          },
        ],
      },
    },
    layout: {
      display: 'table',
      sorting: [{ id: 'title', desc: true }],
      hiddenColumns: [],
      columnOrder: ['b', 'a'],
      columnWidths: { title: 120.5 },
      groupBy: null,
    },
    subpageIds: ['sub_1'],
    order: 3,
    createdAt: T1,
    updatedAt: T2,
  },
  templates: {
    id: 'tpl_1',
    name: NASTY,
    documentId: 'doc_1',
    topicIds: ['top_2', 'top_1'],
    order: 0.5,
    createdAt: T1,
    updatedAt: T2,
  },
  fields: {
    id: 'fld_1',
    name: NASTY,
    holds: 'choices',
    isMultiple: true,
    order: 0.5,
    createdAt: T1,
    updatedAt: T2,
  },
  choices: {
    id: 'cho_1',
    fieldId: 'fld_1',
    name: NASTY,
    color: 'teal',
    order: 0.5,
    createdAt: T1,
    updatedAt: T2,
  },
  folders: {
    id: 'fol_1',
    name: NASTY,
    parentId: 'fol_1',
    order: 0.5,
    createdAt: T1,
    updatedAt: T2,
  },
  tableViews: {
    id: 'tbv_1',
    folderId: 'fol_1',
    name: NASTY,
    filter: { ...EMPTY_TABLE_FILTER, text: NASTY },
    columns: ['title', 'field:fld_1'],
    layout: FIRST_LAYOUT,
    defaults: {},
    practiceOrder: 'weak',
    order: 0.5,
    createdAt: T1,
    updatedAt: T2,
  },
  practiceResults: {
    id: 'res_1',
    conceptId: 'cpt_1',
    practicedAt: T1,
    rating: 'good',
    previousRating: null,
    documentId: null,
    seconds: null,
    createdAt: T1,
    updatedAt: T2,
  },
};

const put = (table: TableName, records: readonly object[], revision = 1) => {
  const target = { db, workspaceId: 'w', revision, actor: 'test' };
  const packed = pack(table, records as WireRecord[]);
  const trimLists = packed.lists.flatMap((list) =>
    SQL[table].trimLists.map((sql) => db.prepare(sql).bind('w', list)),
  );
  return {
    records: putRecords(target, table, packed),
    lists: [...trimLists, ...putLists(target, table, packed)],
  };
};

const read = async <K extends TableName>(table: K, id: string): Promise<WireRecords[K] | null> => {
  const { results } = await db
    .prepare(SQL[table].read)
    .bind('w', JSON.stringify([id]))
    .all<{ record: string }>();
  return results[0] ? (JSON.parse(results[0].record) as WireRecords[K]) : null;
};

beforeEach(async () => {
  await resetDatabase();
  await db.batch([
    db.prepare(
      `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at) VALUES ('w', 'current', 0, 'b0', 0, 'b0', '${T1}')`,
    ),
    db.prepare(`INSERT INTO files VALUES ('${'a'.repeat(64)}', 12345, '${T1}')`),
  ]);
  const others = {
    topics: [{ ...RECORDS.topics, id: 'top_2', fundamentalConceptIds: [] }],
    concepts: [{ ...RECORDS.concepts, id: 'cpt_2', topicIds: [], documentId: null }],
  };
  const all = PARENTS_FIRST.map((name) =>
    put(name, [RECORDS[name], ...(name in others ? others[name as keyof typeof others] : [])]),
  );
  await db.batch([...all.flatMap(({ records }) => records), ...all.flatMap(({ lists }) => lists)]);
});

describe('records and tables', () => {
  it.each(PARENTS_FIRST)('%s come back exactly as they were stored', async (name) => {
    const record = await read(name, RECORDS[name].id);
    expect(record).toEqual(RECORDS[name]);
    // The order of the fields is part of the promise, because clients compare records as text.
    expect(Object.keys(record!)).toEqual(Object.keys(DEFINITIONS[name].fields));
  });

  it.each(PARENTS_FIRST)('every column of %s is described, and no other', async (name) => {
    const { table, fields } = DEFINITIONS[name];
    const author = isContentTable(name) ? ['written_by'] : [];
    const columnsOf = async (tableName: string) => {
      const { results } = await db
        .prepare('SELECT name FROM pragma_table_info(?1) ORDER BY name')
        .bind(tableName)
        .all<{ name: string }>();
      return results.map((column) => column.name);
    };
    const described = Object.values(fields).flatMap((field) =>
      'column' in field ? [field.column] : [],
    );
    expect(await columnsOf(table)).toEqual(
      [...described, ...author, 'workspace_id', 'revision'].toSorted(),
    );
    for (const field of Object.values(fields)) {
      if (!('table' in field)) continue;
      expect(await columnsOf(field.table)).toEqual(
        [field.item, field.owner, 'workspace_id', 'position'].toSorted(),
      );
    }
  });

  /**
   * An earlier version of the app could not delete a board or a topic otherwise, see `0014_board_frames.sql` and
   * `0020_dates_and_template_topics.sql`.
   */
  const NOT_CHECKED = [
    'boardFrames.boardId',
    'boardNodes.frameId',
    'templates.topicIds',
    // `0022_one_model.sql` says why.
    'topics.parentId',
    'concepts.typeId',
    'folders.parentId',
    'practiceResults.conceptId',
    'practiceResults.documentId',
  ];

  it.each(COLLECTION_NAMES)('the database checks every reference of %s', async (name) => {
    const { table, fields } = DEFINITIONS[name];
    const targetsIn = async (tableName: string) => {
      const { results } = await db
        .prepare('SELECT "from" AS "column", "table" AS target FROM pragma_foreign_key_list(?1)')
        .bind(tableName)
        .all<{ column: string; target: string }>();
      return new Map(results.map(({ column, target }) => [column, target]));
    };
    const checked: Record<string, string> = {};
    for (const [property, field] of Object.entries(fields)) {
      const [inTable, column] =
        field.kind === 'ids'
          ? [field.table, field.item]
          : [table, 'column' in field ? field.column : ''];
      const target = (await targetsIn(inTable)).get(column);
      if (target) checked[property] = target;
    }
    const known = Object.entries<TableName>(REFERENCES[name]).map(([field, target]) => [
      field,
      DEFINITIONS[target].table,
    ]);
    expect(checked).toEqual(
      Object.fromEntries(known.filter(([field]) => !NOT_CHECKED.includes(`${name}.${field}`))),
    );
  });

  it('a list is replaced, in its new order', async () => {
    const concept = {
      ...RECORDS.concepts,
      topicIds: ['top_1'],
    };
    const { records, lists } = put('concepts', [concept], 2);
    await db.batch([...records, ...lists]);
    expect(await read('concepts', 'cpt_1')).toEqual(concept);
  });

  it('a template comes without the topics that do not exist any more', async () => {
    const template = { ...RECORDS.templates, topicIds: ['top_gone', 'top_2', 'top_1'] };
    const { records, lists } = put('templates', [template], 2);
    await db.batch([...records, ...lists]);
    expect(await read('templates', 'tpl_1')).toEqual(RECORDS.templates);
  });

  it('what did not change is not written again, because the number of written rows is limited', async () => {
    const { lists } = put('concepts', [RECORDS.concepts], 2);
    const results = await db.batch(lists);
    expect(results.map(({ meta }) => meta.rows_written)).toEqual(results.map(() => 0));
  });

  it('a record can only refer to what exists', async () => {
    const { records } = put('relationships', [
      { ...RECORDS.relationships, id: 'rel_2', targetId: 'cpt_missing' },
    ]);
    await expect(db.batch(records)).rejects.toThrow('FOREIGN KEY constraint failed');
    await expect(db.prepare(SQL.concepts.remove).bind('w', '["cpt_1"]').run()).rejects.toThrow(
      'FOREIGN KEY constraint failed',
    );
  });

  it('content that is no JSON is refused by the database itself', async () => {
    const { records } = put('documents', [{ ...RECORDS.documents, blocks: '[{"id":' }]);
    await expect(db.batch(records)).rejects.toThrow('CHECK constraint failed');
  });

  it('many records become several parameters, of which none is too large in any language', async () => {
    const concepts = Array.from({ length: 700 }, (_, index) => ({
      ...RECORDS.concepts,
      id: `cpt_${index}`,
      description: '\u6f22'.repeat(1000),
    }));
    const lists = toJsonLists(concepts);
    const sizes = lists.map((list) => new TextEncoder().encode(list).length);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MAX_PARAMETER_BYTES);
    expect(lists.flatMap((list) => JSON.parse(list) as object[])).toEqual(concepts);
    await db.batch(put('concepts', concepts).records);
    expect((await read('concepts', 'cpt_699'))?.description).toHaveLength(1000);
  });

  it('nothing is deleted silently together with something else', async () => {
    const { results } = await db
      .prepare(
        "SELECT m.name FROM sqlite_schema m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND (f.on_delete <> 'NO ACTION' OR f.on_update <> 'NO ACTION')",
      )
      .all();
    expect(results).toEqual([]);
  });
});
