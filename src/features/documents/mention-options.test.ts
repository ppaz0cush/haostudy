import { describe, expect, it } from 'vitest';
import type { Concept, Question, Topic } from '@/domain';
import { continuesWord, mentionOptions, type MentionOption } from './mention-options';

const item = (id: string, patch: object = {}) => ({
  id,
  title: id,
  topicIds: ['patterns'],
  archivedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch,
});
const byId = <T>(...items: { id: string }[]) =>
  new Map(items.map((entry) => [entry.id, entry])) as unknown as ReadonlyMap<string, T>;

const knowledge = {
  concepts: byId<Concept>(
    item('Flash sale'),
    item('Flash memory', { archivedAt: '2026-01-02T00:00:00.000Z' }),
    item('Queue', { updatedAt: '2026-01-03T00:00:00.000Z' }),
  ),
  questions: byId<Question>(item('Design a flash sale'), item('Design Ticketmaster')),
  topics: byId<Topic>({ id: 'patterns', name: 'Patterns' } as { id: string }),
};
const name = (option: MentionOption) =>
  option.type === 'none' ? '(none)' : option.type === 'new' ? `+ ${option.title}` : option.title;
const offered = (query: string, ownerId = 'Design Ticketmaster') =>
  mentionOptions(query, knowledge, ownerId).map(name);

describe('the list behind “@”', () => {
  it('begins with what was changed last, without archived concepts and the text itself', () => {
    expect(offered('')).toEqual(['Queue', 'Flash sale', 'Design a flash sale']);
  });

  it('finds concepts and questions, and creates only what does not exist', () => {
    expect(offered('flash')).toEqual(['Flash sale', 'Design a flash sale', '+ flash']);
    expect(offered('FLASH sale')).toEqual(['Flash sale', 'Design a flash sale']);
    expect(offered('CAP theorem')).toEqual(['(none)', '+ CAP theorem']);
  });

  it('does not create a second concept with the title of the text itself', () => {
    expect(offered('queue', 'Queue')).toEqual([]);
  });

  it('goes away when the “@” is a part of a sentence', () => {
    expect(offered(' 9 am')).toEqual([]);
    expect(offered('home, then we go on')).toEqual([]);
    expect(offered('noon we meet all of them there')).toEqual([]);
  });
});

it('leaves e-mail addresses and code alone, but not languages without spaces', () => {
  for (const text of ['hao', 'hao.p', 'hao+1', 'Žofia', 'use `'])
    expect(continuesWord(text)).toBe(true);
  for (const text of ['', 'see ', '(', '见']) expect(continuesWord(text)).toBe(false);
});
