import { expect, it } from 'vitest';
import type { Board, Concept, Question } from '../entities';
import { EMPTY_BOARD_FILTER, filterBoards } from './board-filter';
import { EMPTY_CONCEPT_FILTER, filterConcepts } from './concept-filter';
import { matchesDate, type DateFilter } from './date-filter';
import { EMPTY_QUESTION_FILTER, filterQuestions } from './question-filter';

const today = new Date(2027, 0, 10, 9);
const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).toISOString();

it('compares dates by the days of the user', () => {
  expect(matchesDate(at(10, 0), { type: 'last', days: 1 }, today)).toBe(true);
  expect(matchesDate(at(9, 23), { type: 'last', days: 1 }, today)).toBe(false);
  expect(matchesDate(at(4), { type: 'last', days: 7 }, today)).toBe(true);
  expect(matchesDate(at(3), { type: 'last', days: 7 }, today)).toBe(false);
  const range = { type: 'between', from: '2027-01-04', to: '2027-01-05' } as const;
  expect([3, 4, 5, 6].map((day) => matchesDate(at(day, 23), range, today))).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect(matchesDate(at(9), { ...range, to: null }, today)).toBe(true);
});

it('takes more days than there have been as all of them', () => {
  expect(matchesDate(at(1), { type: 'last', days: 1e12 }, today)).toBe(true);
});

it('asks concepts, questions and boards for both dates', () => {
  const dated = (id: string, createdAt: string, updatedAt: string) => ({
    id,
    title: id,
    name: id,
    description: '',
    note: '',
    topicIds: [],
    archivedAt: null,
    createdAt,
    updatedAt,
  });
  const records = [
    dated('old', at(1), at(2)),
    dated('old, but edited', at(1), at(10)),
    dated('new', at(9), at(10)),
  ];
  const now = today.getTime();
  const find = (filter: { created?: DateFilter; updated?: DateFilter }) => {
    const found = [
      filterConcepts(
        records as unknown as Concept[],
        { ...EMPTY_CONCEPT_FILTER, ...filter },
        () => false,
        now,
      ),
      filterQuestions(
        records.map((record) => ({ ...record, conceptIds: [] })) as unknown as Question[],
        { ...EMPTY_QUESTION_FILTER, ...filter },
        now,
      ),
      filterBoards(
        records as unknown as Board[],
        { ...EMPTY_BOARD_FILTER, ...filter },
        () => [],
        now,
      ),
    ].map((some) => some.map(({ id }) => id));
    expect(found).toEqual([found[0], found[0], found[0]]);
    return found[0];
  };
  const lately = { type: 'last', days: 3 } as const;
  expect(find({})).toEqual(['old', 'old, but edited', 'new']);
  expect(find({ updated: lately })).toEqual(['old, but edited', 'new']);
  expect(find({ created: lately })).toEqual(['new']);
  const before = { type: 'between', from: null, to: '2027-01-05' } as const;
  expect(find({ created: before, updated: lately })).toEqual(['old, but edited']);
});
