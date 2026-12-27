import { describe, expect, it } from 'vitest';
import type { ActivityStay, ActivityThing, AiJob, UndoProgress } from '@/contract';
import { causeOf, describeOutcome } from './outcome';

const job: AiJob = {
  id: 'job_1',
  actor: 'AI: Claude',
  title: 'Tạo bảng về Kafka 🎯',
  startedAt: '2026-01-01T10:00:00.000Z',
  changedAt: '2026-01-01T10:00:00.000Z',
  undoneAt: null,
  state: 'done',
  canUndo: true,
  canBringBack: false,
  created: { board: 1, concept: 12 },
  changed: { document: 1 },
  deleted: {},
  stayCount: 0,
  things: [],
};
const other = { id: 'job_2', actor: 'key: Copilot', title: '' };
const nothing: ActivityStay = {
  because: 'changed',
  fields: [],
  blockIds: [],
  excerpts: [],
  neededBy: null,
  job: null,
};
const thing = (type: ActivityThing['type'], title: string, stay: Partial<ActivityStay> = {}) => ({
  type,
  id: title,
  title,
  of: null,
  exists: true,
  stays: { ...nothing, ...stay },
});
const outcome = (stays: UndoProgress['stays'], more: Partial<UndoProgress> = {}, before = job) =>
  describeOutcome(before, 'undo', { changed: 3, stays, stayCount: stays.length, job, ...more });
const cause = (type: ActivityThing['type'], stay: Partial<ActivityStay>) => {
  const { who, does } = causeOf(type, { ...nothing, ...stay });
  return `${who} ${does}`;
};

describe('what is said after undoing', () => {
  it('counts what came back', () => {
    expect(outcome([])).toEqual({
      title: 'Undone: “Tạo bảng về Kafka 🎯”',
      description: '12 concepts and 1 board were removed and 1 text is as before.',
    });
  });

  it('names what stayed, once for each reason', () => {
    const { title, description } = outcome(
      [
        thing('concept', 'Partition', { fields: ['title'] }),
        thing('document', 'Offset'),
        thing('concept', 'Broker', { because: 'needed', neededBy: thing('board', 'Của tôi') }),
        ...['A', 'B', 'C', 'D'].map((name) => thing('question', name, { fields: ['status'] })),
      ],
      { stayCount: 9 },
    );
    expect(title).toBe('Partly undone: “Tạo bảng về Kafka 🎯”');
    expect(description).toBe(
      'Not undone, because you have changed it since: “Partition”, “A”, “B” and 2 more. ' +
        'Not undone, because it was changed since: the text of “Offset”. ' +
        'Not undone for other reasons: 3 more.',
    );
  });

  it('says when nothing could be done, or somebody else has done it already', () => {
    const rest = outcome(
      [thing('concept', 'Partition')],
      { changed: 0 },
      { ...job, state: 'partly_undone' },
    );
    expect(rest.title).toContain('Nothing more undone');
    expect(outcome([], { changed: 0 }).title).toBe('There was nothing left to undo');
  });

  it('shortens long names without breaking a letter', () => {
    const { title } = outcome([], {}, { ...job, title: '👩‍💻'.repeat(80) });
    expect(title).toBe(`Undone: “${'👩‍💻'.repeat(59)}…”`);
  });
});

describe('why something stays', () => {
  it('never says that he has changed a text when it can have been another AI', () => {
    const excerpts = ['RDB nhanh hơn', 'AOF an toàn hơn'];
    expect(cause('document', { excerpts })).toBe(
      '“RDB nhanh hơn” and “AOF an toàn hơn” were changed since',
    );
    expect(
      cause('document', { excerpts: ['RDB nhanh hơn'], job: { ...other, title: 'Thêm so sánh' } }),
    ).toBe('“Thêm so sánh” by Copilot has changed the text since, and “RDB nhanh hơn” was changed');
  });

  it('names the details as the app calls them, and is only sure about a single one', () => {
    expect(cause('concept', { fields: ['title', 'topicIds'] })).toBe(
      'you have changed Title and Topics since',
    );
    expect(cause('node', { fields: ['x', 'y'], job: other })).toBe(
      'Copilot has changed Position since',
    );
    expect(cause('concept', { fields: ['title', 'priority'], job: other })).toBe(
      'Copilot has changed at least one of these since: Title, Priority',
    );
  });
});
