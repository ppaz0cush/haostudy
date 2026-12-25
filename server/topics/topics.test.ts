import { beforeEach, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { TopicAnswer } from './schema';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const names = async () =>
  (await program.ask<{ items: TopicAnswer[] }>('GET', '/topics')).items.map(({ name }) => name);

it('topics are listed in the order of the user, and new ones come last', async () => {
  const databases = await program.create('/topics', { name: 'Databases' });
  await program.create('/topics', { name: 'Caching' });
  expect(await names()).toEqual(['Databases', 'Caching']);
  await program.ask('PATCH', `/topics/${databases}`, { order: 99, name: 'Data' });
  expect(await names()).toEqual(['Caching', 'Data']);
});

it('deleting a topic keeps what belongs to it', async () => {
  const topic = await program.create('/topics', { name: 'Caching' });
  const other = await program.create('/topics', { name: 'Databases' });
  const concept = await program.create('/concepts', { title: 'Cache', topicIds: [topic, other] });
  const question = await program.create('/questions', { title: 'Why?', topicIds: [topic] });
  const board = await program.create('/boards', { name: 'Overview', topicIds: [topic] });

  const { deleted, changed } = await program.ask<{
    deleted: object[];
    changed: { id: string }[];
  }>('DELETE', `/topics/${topic}`);
  expect(deleted).toEqual([{ type: 'topic', id: topic }]);
  expect(changed.map(({ id }) => id).toSorted()).toEqual([concept, question, board].toSorted());
  expect(await program.ask('GET', `/concepts/${concept}`)).toMatchObject({ topicIds: [other] });
  expect(await program.ask('GET', `/questions/${question}`)).toMatchObject({ topicIds: [] });
});

it('a topic only names concepts that exist', async () => {
  const answer = await program.ask('POST', '/topics', {
    name: 'Caching',
    fundamentalConceptIds: ['cpt_nope'],
  });
  expect(answer.error).toMatchObject({
    code: 'inconsistent',
    message: expect.stringMatching(/^body.fundamentalConceptIds: there is no concept "cpt_nope"/),
  });
});
