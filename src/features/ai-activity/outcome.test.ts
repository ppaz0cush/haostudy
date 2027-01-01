import { describe, expect, it } from 'vitest';
import type { ActivityStay, ActivityThing, AiJob, UndoProgress } from '@/contract';
import { causeOf, describeOutcome, sayWhoReads } from './outcome';

const job: AiJob = {
  id: 'job_1',
  actor: 'AI: Claude',
  title: 'Tạo bảng về Kafka 🎯',
  startedAt: '2026-01-01T10:00:00.000Z',
  changedAt: '2026-01-01T10:00:00.000Z',
  undoneAt: null,
  undoneBy: null,
  broughtBackAt: null,
  broughtBackBy: null,
  state: 'done',
  canUndo: true,
  canBringBack: false,
  created: { concept: 12, topic: 1 },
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
  describeOutcome(before, 'undo', {
    changed: 3,
    stays,
    stayCount: stays.length,
    job,
    renamed: [],
    ...more,
  });
const cause = (type: ActivityThing['type'], stay: Partial<ActivityStay>) => {
  const { who, does } = causeOf(type, { ...nothing, ...stay });
  return `${who} ${does}`;
};

describe('what is said after undoing', () => {
  it('counts what came back', () => {
    expect(outcome([])).toEqual({
      title: 'Undone: “Tạo bảng về Kafka 🎯”',
      description: '12 concepts and 1 topic were removed and 1 page is as before.',
    });
  });

  it('names what stayed, once for each reason', () => {
    const { title, description } = outcome(
      [
        thing('concept', 'Partition', { fields: ['title'] }),
        thing('document', 'Offset'),
        thing('concept', 'Broker', { because: 'needed', neededBy: thing('topic', 'Của tôi') }),
        ...['A', 'B', 'C', 'D'].map((name) => thing('concept', name, { fields: ['status'] })),
        thing('setting', 'preferences.theme'),
      ],
      { stayCount: 10 },
    );
    expect(title).toBe('Partly undone: “Tạo bảng về Kafka 🎯”');
    expect(description).toBe(
      'Not undone, because it was changed since: “Partition”, the page of “Offset”, “A” and 4 more. ' +
        'Not undone, because “Của tôi” needs it: “Broker”. ' +
        'Not undone for other reasons: 2 more.',
    );
  });

  it('says that somebody has written in a text, in the words of the app', () => {
    const { description } = outcome([
      thing('concept', 'Partition', { fields: ['documentId'] }),
      thing('concept', 'Kafka là gì?', { fields: ['documentId'], job: other }),
    ]);
    expect(description).toBe(
      'Not undone, because something was written in its page since: “Partition”. ' +
        'Not undone, because Copilot has written in its page since: “Kafka là gì?”.',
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

  it('names the paragraph that is gone, not the text that is still there', () => {
    const gone = thing('document', 'Offset', { because: 'deleted', excerpts: ['Của AI 🤖'] });
    expect(outcome([gone]).description).toBe(
      'Not undone, because “Của AI 🤖” was deleted since: the page of “Offset”.',
    );
  });

  it('shortens long names without breaking a letter', () => {
    const { title } = outcome([], {}, { ...job, title: '👩‍💻'.repeat(80) });
    expect(title).toBe(`Undone: “${'👩‍💻'.repeat(59)}…”`);
  });
});

it('says which pages others can read as they are now, each of them once', () => {
  const concept = (id: string, title: string) => ({
    type: 'concept' as const,
    id,
    title,
    exists: true,
    of: null,
  });
  const page = (of: ActivityThing): ActivityThing => ({ ...of, type: 'document', id: 'doc', of });
  const [plan, privateOne, raft] = [
    concept('a', 'Plan'),
    concept('b', 'Other'),
    concept('c', 'Raft'),
  ];
  const isShared = (id: string) => id !== 'b';
  expect(sayWhoReads([page(plan), plan, privateOne], isShared)).toBe(
    ' “Plan” is shared: others see how it is now.',
  );
  expect(sayWhoReads([plan, page(raft)], isShared)).toBe(
    ' “Plan” and “Raft” are shared: others see how they are now.',
  );
  expect(sayWhoReads([privateOne], isShared)).toBe('');
});

describe('why something stays', () => {
  const excerpts = ['RDB nhanh hơn', 'AOF an toàn hơn'];

  it('never says that it was the user, because nobody knows that', () => {
    expect(cause('document', { excerpts })).toBe(
      '“RDB nhanh hơn” and “AOF an toàn hơn” were changed since',
    );
    expect(cause('concept', { fields: ['title', 'topicIds'] })).toBe(
      'its name and its topics were changed since',
    );
    expect(cause('line', { fields: ['sourceId', 'typeId'] })).toBe(
      'where it begins and its kind were changed since',
    );
    expect(cause('setting', {})).toBe('it was changed since');
  });

  it('names another job, with the details as the app calls them', () => {
    expect(cause('document', { excerpts, job: { ...other, title: 'Thêm so sánh' } })).toBe(
      '“Thêm so sánh” by Copilot has changed “RDB nhanh hơn” and “AOF an toàn hơn” since',
    );
    expect(cause('table view', { fields: ['filter'], job: other })).toBe(
      'Copilot has changed its filter since',
    );
    expect(cause('concept', { fields: ['title', 'documentId'], job: other })).toBe(
      'Copilot has changed its name and its page since',
    );
  });
});
