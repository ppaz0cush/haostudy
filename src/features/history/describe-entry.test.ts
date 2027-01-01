import { describe, expect, it } from 'vitest';
import type { TrashEntry } from '@/data';
import { describeEntry, describeProblems, entryTitle } from './describe-entry';

type Table = TrashEntry['items'][number]['table'];

const entry = (
  items: [Table, name: string, isBack?: boolean][],
  rest: Partial<TrashEntry> = {},
): TrashEntry => ({
  step: 'step',
  at: '2026-01-01T00:00:00.000Z',
  actor: 'Firefox',
  items: items.map(([table, name, isBack = false]) => ({ table, id: name, name, isBack })),
  itemCount: items.length,
  deleted: {},
  changed: {},
  texts: 0,
  ...rest,
});

describe('an entry of the trash', () => {
  it('is named after what was deleted', () => {
    expect(entryTitle(entry([['concepts', 'Kafka']]))).toBe('“Kafka”');
    expect(
      entryTitle(
        entry(
          [
            ['concepts', 'Kafka'],
            ['concepts', 'Redis'],
          ],
          { itemCount: 1200 },
        ),
      ),
    ).toBe('“Kafka”, “Redis” and 1,198 more');
  });

  it('says what belonged to it and what is linked to it', () => {
    expect(
      describeEntry(
        entry([['concepts', 'Kafka']], {
          deleted: { concepts: 1, relationships: 3, practiceResults: 1 },
          texts: 1,
        }),
      ),
    ).toBe('Concept, with its page, 3 lines and 1 result');
    expect(
      describeEntry(
        entry([['topics', 'Databases']], {
          deleted: { topics: 1 },
          changed: { concepts: 14, topics: 2 },
        }),
      ),
    ).toBe('Topic, with 2 topics below it, which stayed, used by 14 concepts');
    expect(
      describeEntry(entry([['folders', 'Kafka']], { deleted: { folders: 1, tableViews: 4 } })),
    ).toBe('Folder, with 4 table views');
    expect(
      describeEntry(
        entry(
          [
            ['relationships', 'A → B'],
            ['relationships', 'B → C'],
          ],
          { deleted: { relationships: 2 } },
        ),
      ),
    ).toBe('2 lines');
  });

  it('says what is missing when it exists again', () => {
    expect(
      describeEntry(
        entry([['concepts', 'Kafka', true]], { deleted: { relationships: 1, practiceResults: 2 } }),
      ),
    ).toBe('Exists again, still missing: 1 line and 2 results');
  });
});

describe('describeProblems', () => {
  it('is silent when everything is back', () => {
    expect(describeProblems({ incomplete: {}, replaced: {}, lostLinks: 0 })).toBeUndefined();
  });

  it('says what is not back and what to do', () => {
    expect(describeProblems({ incomplete: { relationships: 1 }, replaced: {}, lostLinks: 2 })).toBe(
      'Still in the trash: 1 line, because it belongs to something that is still deleted. Restore that, and then this entry again. 2 links to something that is still deleted are missing. To keep them, undo this and first restore what was deleted later.',
    );
  });
});
