import { expect, it } from 'vitest';
import type { TableName } from '@/contract';
import { startProgram } from '../testing/program';
import type { Overview } from './schema';

/** Where the overview tells about each kind of record. For a new kind, the compiler asks here. */
const TOLD: Record<TableName, keyof Overview | keyof Overview['counts'] | 'not here'> = {
  topics: 'topics',
  concepts: 'concepts',
  relationshipTypes: 'lineKinds',
  relationships: 'lines',
  documents: 'not here',
  drawings: 'drawings',
  attachments: 'files',
  fields: 'fields',
  choices: 'conceptsOfType',
  folders: 'folders',
  tableViews: 'not here',
  practiceResults: 'not here',
};

it('tells about every kind of record', async () => {
  const program = await startProgram();
  const { meaning: _, counts, ...lists } = await program.ask<Overview>('GET', '/overview');
  const told = Object.keys({ ...counts, ...lists });
  expect(new Set(told)).toEqual(
    new Set(Object.values(TOLD).filter((place) => place !== 'not here')),
  );
});

it('counts for every topic what is filed there or below it', async () => {
  const program = await startProgram();
  const caching = await program.create('/topics', { name: 'Caching' });
  const redis = await program.create('/topics', { name: 'Redis', parentId: caching });
  await program.create('/concepts', { title: 'A', topicIds: [caching] });
  await program.create('/concepts', { title: 'B', topicIds: [redis] });
  const { topics } = await program.ask<Overview>('GET', '/overview');
  expect(topics).toMatchObject([
    { id: caching, concepts: 2 },
    { id: redis, parentId: caching, concepts: 1 },
  ]);
});
