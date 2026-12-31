import {
  ANY_DATE,
  EMPTY_BOARD_FILTER,
  EMPTY_CONCEPT_FILTER,
  EMPTY_QUESTION_FILTER,
  NO_CONDITIONS,
} from '@/domain';
import { describe, expect, it } from 'vitest';
import {
  currentSchemaVersion,
  migrateChange,
  migrateRecord,
  migrateSnapshot,
  type Migration,
} from './migrations';
import { COLLECTION_SCHEMAS } from './schemas';
import type { WorkspaceCollections, WorkspaceSnapshot } from './stored';

const snapshotWith = (collections: object): WorkspaceSnapshot => ({
  collections: collections as WorkspaceCollections,
  documents: [],
  drawings: [],
  attachments: [],
});

const ANY_DATES = { updated: ANY_DATE, created: ANY_DATE };

/** Backups, the data in the browser and unsaved changes all go through these. */
describe('upgrading data of an earlier version', () => {
  it('adds the note about dates that were set by hand', () => {
    const old = { id: 'a', title: 'Years of knowledge' };
    const upgraded = expect.objectContaining({ ...old, datesSetAt: null }) as object;
    for (const table of ['concepts', 'questions', 'boards'] as const) {
      expect(migrateRecord(table, old, 1)).toEqual(upgraded);
      expect(migrateSnapshot(snapshotWith({ [table]: [old] }), 1).collections[table]).toEqual([
        upgraded,
      ]);
    }
    // A newer record can end up in data that was put aside by an older version.
    const recent = { id: 'a', datesSetAt: '2026-01-01T00:00:00.000Z' };
    expect(migrateRecord('concepts', recent, 1)).toMatchObject(recent);
  });

  it('adds an empty note to questions', () => {
    const old = { id: 'a', title: 'Why?', datesSetAt: null };
    expect(migrateRecord('questions', old, 3)).toMatchObject({ ...old, note: '' });
    const recent = { id: 'a', note: 'Forgot the expiry' };
    expect(migrateRecord('questions', recent, 3)).toMatchObject(recent);
  });

  it('renames the statuses and forgets the difficulty', () => {
    const rename = (status: string) => migrateRecord('concepts', { id: 'a', status }, 4);
    expect(rename('not-started')).toMatchObject({ id: 'a', status: 'new' });
    expect(rename('needs-review')).toMatchObject({ id: 'a', status: 'editing' });
    expect(rename('solid')).toMatchObject({ id: 'a', status: 'solid' });

    const simple = {
      id: 'a',
      filter: { text: '', statuses: ['not-started', 'needs-review'] },
      layout: { sorting: [{ id: 'status', desc: false }], groupBy: 'status' },
    };
    expect(migrateRecord('savedViews', simple, 4)).toEqual({
      id: 'a',
      filter: {
        text: '',
        statuses: ['new', 'editing'],
        topicMatch: 'any',
        advanced: NO_CONDITIONS,
        ...ANY_DATES,
      },
      layout: {
        display: 'table',
        sorting: [{ id: 'status', desc: false }],
        hiddenColumns: [],
        columnOrder: [],
        columnWidths: {},
        groupBy: 'status',
      },
      subpageIds: [],
    });
    const withDifficulty = {
      id: 'b',
      filter: { text: 'cache', difficulties: ['hard'] },
      layout: {
        sorting: [
          { id: 'difficulty', desc: true },
          { id: 'title', desc: false },
        ],
        hiddenColumns: ['difficulty', 'note'],
        columnOrder: ['title', 'difficulty', 'note'],
        columnWidths: { difficulty: 80, note: 200 },
        groupBy: 'difficulty',
      },
    };
    expect(migrateRecord('savedViews', withDifficulty, 4)).toEqual({
      id: 'b',
      filter: { text: 'cache', topicMatch: 'any', advanced: NO_CONDITIONS, ...ANY_DATES },
      layout: {
        display: 'table',
        sorting: [{ id: 'title', desc: false }],
        hiddenColumns: ['note'],
        columnOrder: ['title', 'note'],
        columnWidths: { note: 200 },
        groupBy: null,
      },
      subpageIds: [],
    });
  });

  it('accepts a view without an advanced filter, as the version before saves it after going back', () => {
    const { filter } = COLLECTION_SCHEMAS.savedViews.parse({
      id: 'viw_1',
      scope: 'questions',
      name: 'Weak',
      filter: { ...EMPTY_QUESTION_FILTER, advanced: undefined },
      layout: {
        sorting: [],
        hiddenColumns: [],
        columnOrder: [],
        columnWidths: {},
        groupBy: null,
      },
      subpageIds: [],
      order: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(filter.advanced).toEqual(NO_CONDITIONS);
  });

  it('gives boards the lowest priority, and only their views a filter for it', () => {
    expect(migrateRecord('boards', { id: 'a', updatedAt: 'then' }, 13)).toEqual({
      id: 'a',
      updatedAt: 'then',
      priority: 'low',
      drawingIds: [],
      isMindmap: false,
    });
    expect(migrateRecord('boards', { id: 'a', priority: 'high' }, 13)).toMatchObject({
      priority: 'high',
    });
    const view = (scope: string) => ({ id: 'a', scope, filter: { text: 'x' } });
    expect(migrateRecord('savedViews', view('boards'), 13)).toEqual({
      ...view('boards'),
      filter: { text: 'x', priorities: [], ...ANY_DATES },
    });
    expect(migrateRecord('savedViews', view('concepts'), 13)).not.toHaveProperty(
      'filter.priorities',
    );
  });

  it('accepts a view of boards without priorities, as the version before saves it after going back', () => {
    const { priorities: _, ...filter } = EMPTY_BOARD_FILTER;
    const view = COLLECTION_SCHEMAS.savedViews.parse({
      id: 'viw_1',
      name: 'Mine',
      scope: 'boards',
      filter,
      layout: {
        sorting: [],
        hiddenColumns: [],
        columnOrder: [],
        columnWidths: {},
        groupBy: null,
      },
      subpageIds: [],
      order: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(view.filter).toEqual(EMPTY_BOARD_FILTER);
  });

  it('gives questions the status "new"', () => {
    const old = { id: 'a', title: 'Why?', confidence: 5 };
    expect(migrateRecord('questions', old, 5)).toMatchObject({ ...old, status: 'new' });
    const recent = { id: 'a', status: 'editing' };
    expect(migrateRecord('questions', recent, 5)).toMatchObject(recent);
  });

  it('puts everything that was there before on no page', () => {
    for (const table of ['concepts', 'questions', 'boards', 'savedViews'] as const) {
      expect(migrateRecord(table, { id: 'a' }, 11)).toMatchObject({ id: 'a', subpageIds: [] });
      const recent = { id: 'a', subpageIds: ['sub_1'] };
      expect(migrateRecord(table, recent, 11)).toMatchObject(recent);
    }
  });

  it('leaves every board what it was, a graph or a drawing', () => {
    expect(migrateRecord('boards', { id: 'a' }, 15)).toEqual({
      id: 'a',
      drawingIds: [],
      isMindmap: false,
    });
    const recent = { id: 'a', drawingIds: ['drw_1'], isMindmap: true };
    expect(migrateRecord('boards', recent, 15)).toEqual(recent);
  });

  it('shows every view as the table that it was', () => {
    const upgraded = migrateRecord('savedViews', { id: 'a', layout: { groupBy: 'topic' } }, 17);
    expect(upgraded).toMatchObject({ layout: { groupBy: 'topic', display: 'table' } });
    const recent = { id: 'a', layout: { display: 'board' } };
    expect(migrateRecord('savedViews', recent, 17)).toMatchObject(recent);
  });

  it('gives views filters for dates that let everything through, and templates no topics', () => {
    const view = { id: 'a', filter: { text: 'x' } };
    expect(migrateRecord('savedViews', view, 18)).toEqual({
      id: 'a',
      filter: { text: 'x', ...ANY_DATES },
    });
    expect(migrateRecord('templates', { id: 'a' }, 18)).toEqual({ id: 'a', topicIds: [] });
    const dated = { id: 'a', filter: { ...ANY_DATES, updated: { type: 'last', days: 7 } } };
    expect(migrateRecord('savedViews', dated, 18)).toEqual(dated);
    const recent = { id: 'a', topicIds: ['top_1'] };
    expect(migrateRecord('templates', recent, 18)).toEqual(recent);
  });

  it.each([
    ['concepts', EMPTY_CONCEPT_FILTER],
    ['questions', EMPTY_QUESTION_FILTER],
    ['boards', EMPTY_BOARD_FILTER],
  ])(
    'accepts a view of %s without dates, as the version before saves it after going back',
    (scope, empty) => {
      const { updated: _, created: __, ...filter } = empty;
      const view = COLLECTION_SCHEMAS.savedViews.parse({
        id: 'viw_1',
        name: 'Mine',
        scope,
        filter,
        layout: {
          display: 'table',
          sorting: [],
          hiddenColumns: [],
          columnOrder: [],
          columnWidths: {},
          groupBy: null,
        },
        subpageIds: [],
        order: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      expect(view.filter).toEqual({ ...filter, ...ANY_DATES });
    },
  );

  it('starts with empty tables for kinds of records that came later', () => {
    const { drawings: _, ...old } = snapshotWith({ concepts: [] });
    const { drawings, collections } = migrateSnapshot(old as WorkspaceSnapshot, 1);
    expect(drawings).toEqual([]);
    expect(collections.questionReviews).toEqual([]);
  });

  it('adds the templates once, and never again after they were changed or deleted', () => {
    const old = snapshotWith({ concepts: [] });
    const upgraded = migrateSnapshot(old, 6);
    expect(upgraded.collections.templates.map(({ name }) => name)).toEqual([
      'Design problem',
      'Pattern',
      'Coding problem',
      'Story',
    ]);
    const texts = new Set(upgraded.documents.map(({ id }) => id));
    expect(upgraded.collections.templates.every(({ documentId }) => texts.has(documentId!))).toBe(
      true,
    );
    expect(old.documents).toEqual([]);

    const mine = { ...upgraded.collections.templates[0]!, name: 'My way' };
    const kept = snapshotWith({ templates: [mine] });
    expect(migrateSnapshot(kept, 7).collections.templates).toEqual([mine]);
    // Data that was put aside by an older version can contain what a newer one has written.
    expect(migrateSnapshot(kept, 6).collections.templates).toHaveLength(4);
    expect(migrateSnapshot(kept, 6).collections.templates).toContainEqual(mine);
  });

  it('upgrades an unsaved change together with what it was based on, and only once', () => {
    const migrations: Migration[] = [
      {
        version: 99,
        description: '',
        tables: { concepts: (concept) => ({ ...concept, aliases: [] }) },
      },
    ];
    const change = { table: 'concepts' as const, value: { id: 'a' }, base: { id: 'a' } };
    const upgraded = { id: 'a', aliases: [] };
    expect(migrateChange(change, 1, migrations)).toMatchObject({ value: upgraded, base: upgraded });
    expect(migrateChange(change, 99, migrations)).toEqual(change);
    expect(migrateChange({ ...change, value: null }, 1, migrations).value).toBeNull();
    expect(currentSchemaVersion(migrations)).toBe(99);
  });
});
