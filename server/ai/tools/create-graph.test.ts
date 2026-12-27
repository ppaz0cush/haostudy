import { beforeEach, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';
import { kind } from '../../testing/records';

interface Created {
  board: { id: string; name: string; isNew: boolean; url: string };
  created: { concepts: { id: string; title: string }[]; connections: number };
  usedAgain: {
    concepts: { id: string; title: string; isArchived: boolean }[];
    connections: number;
  };
  notes?: string[];
}
interface Board {
  nodes: { conceptId: string; title: string; x: number; y: number }[];
  connections: { reads: string }[];
}

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  await program.store([
    {
      ...kind('rlt_uses'),
      value: { ...kind('rlt_uses').value, name: 'uses', inverseName: 'used by' },
    },
    { ...kind('rlt_part'), value: { ...kind('rlt_part').value, name: 'is part of' } },
  ] as Parameters<Program['store']>[0]);
  ai = await startWriter();
});

const create = (graph: object) => ai.use<Created>('create_graph', graph);
const boardOf = (id: string) =>
  program.ask<Board>('GET', `/boards/${id}?include=nodes,connections`);
const count = async (path: string) => (await program.ask<{ total: number }>('GET', path)).total;

const KAFKA = {
  newBoard: 'Kafka 🎯',
  concepts: [
    {
      key: 'group',
      title: 'Nhóm tiêu dùng',
      description: 'Nhiều consumer cùng đọc một topic.',
      markdown: '## Cách hoạt động\n\n```java\nconsumer.subscribe(List.of("a"));\n```\n\n- [x] 🎉',
      references: [{ title: 'Tài liệu', url: 'https://example.com/kafka' }],
    },
    { key: 'consumer', title: 'Consumer' },
    { key: 'partition', title: 'Partition' },
  ],
  connections: [
    { source: 'consumer', target: 'group', kind: 'is part of' },
    { source: 'consumer', target: 'Partition', kind: 'rlt_uses', label: 'reads from' },
  ],
};

it('creates concepts with their texts, connections and a board in one step', async () => {
  const topicId = await program.create('/topics', { name: 'Kafka' });
  const answer = await create({ ...KAFKA, topicIds: [topicId] });
  expect(answer).toMatchObject({
    board: { name: 'Kafka 🎯', isNew: true, url: `http://localhost/boards/${answer.board.id}` },
    created: { concepts: KAFKA.concepts.map(({ title }) => ({ title })), connections: 2 },
    usedAgain: { concepts: [], connections: 0 },
  });
  expect(answer.notes).toBeUndefined();

  const { nodes, connections } = await boardOf(answer.board.id);
  expect(connections.map(({ reads }) => reads).toSorted()).toEqual([
    'Consumer is part of Nhóm tiêu dùng',
    'Consumer reads from Partition',
  ]);
  const heightOf = (title: string) => nodes.find((node) => node.title === title)!.y;
  expect(heightOf('Consumer')).toBeLessThan(heightOf('Partition'));

  const [group] = answer.created.concepts;
  const concept = await program.ask('GET', `/concepts/${group!.id}?include=document`);
  expect(concept).toMatchObject({
    description: 'Nhiều consumer cùng đọc một topic.',
    topicIds: [topicId],
    references: KAFKA.concepts[0]!.references,
    document: { markdown: expect.stringContaining('consumer.subscribe(List.of("a"));') },
  });
  expect(await ai.steps()).toBe(1);
});

it('uses again what exists, by its id or title, and changes nothing about it', async () => {
  const consumer = await program.create('/concepts', {
    title: 'Consumer',
    description: 'My words',
    document: { markdown: 'My text' },
  });
  const group = await program.create('/concepts', { title: 'Nhóm tiêu dùng' });
  await program.create('/connections', { sourceId: consumer, targetId: group, kindId: 'rlt_part' });
  await program.ask('PATCH', `/concepts/${group}`, { archived: true });
  const before = await program.ask('GET', `/concepts/${consumer}?include=document`);

  const answer = await create({
    ...KAFKA,
    concepts: [
      { key: 'group', title: 'nhóm  TIÊU dùng', description: 'Not saved' },
      { key: 'consumer', id: consumer, markdown: 'Not saved' },
      { key: 'partition', title: 'Partition' },
      { key: 'other', title: 'Nhóm tiêu dũng' },
    ],
  });
  expect(answer.created).toMatchObject({
    concepts: [{ title: 'Partition' }, { title: 'Nhóm tiêu dũng' }],
    connections: 1,
  });
  expect(answer.usedAgain.connections).toBe(1);
  expect(answer.usedAgain.concepts).toHaveLength(2);
  expect(answer.usedAgain.concepts).toContainEqual({
    id: group,
    title: 'Nhóm tiêu dùng',
    isArchived: true,
  });
  expect(answer.notes).toEqual([expect.stringContaining('edit_text')]);
  expect(await program.ask('GET', `/concepts/${consumer}?include=document`)).toEqual(before);
  expect((await boardOf(answer.board.id)).nodes).toHaveLength(4);
});

it('puts new ones below what is on a board that exists, and moves nothing', async () => {
  const redis = await program.create('/concepts', { title: 'Redis' });
  const boardId = await program.create('/boards', {
    name: 'Mine',
    nodes: [{ conceptId: redis, x: 500, y: 300, width: 200, height: 80 }],
  });
  const answer = await create({
    boardId,
    concepts: [
      { key: 'aside', title: 'Cache-aside' },
      { key: 'ttl', title: 'TTL' },
    ],
    connections: [
      { source: 'aside', target: 'Redis', kind: 'uses' },
      { source: 'ttl', target: 'aside', kind: 'used by' },
    ],
  });
  expect(answer.board).toMatchObject({ id: boardId, name: 'Mine', isNew: false });
  const { nodes, connections } = await boardOf(boardId);
  expect(nodes.find(({ conceptId }) => conceptId === redis)).toMatchObject({ x: 500, y: 300 });
  for (const { conceptId, y } of nodes) if (conceptId !== redis) expect(y).toBeGreaterThan(380);
  expect(connections.map(({ reads }) => reads).toSorted()).toEqual([
    'Cache-aside uses Redis',
    'Cache-aside uses TTL',
  ]);
});

it('says everything that is wrong at once, and creates nothing', async () => {
  const twins = [
    await program.create('/concepts', { title: 'Index' }),
    await program.create('/concepts', { title: 'INDEX' }),
  ];
  const { error } = await create({
    newBoard: 'Wrong',
    concepts: [
      { key: 'a', title: 'A' },
      { key: 'a', title: 'B' },
      { key: 'c', title: 'a' },
      { key: 'd', id: 'cpt_nothing' },
      { key: 'e' },
      { key: 'f', title: 'index' },
    ],
    connections: [
      { source: 'a', target: 'nowhere', kind: 'is used with' },
      { source: 'c', target: 'a', kind: 'belongs to' },
    ],
  });
  expect(error!.split('\n')).toEqual([
    expect.stringContaining('concepts.3: "cpt_nothing" is no concept'),
    expect.stringContaining('concepts.4: needs a title'),
    expect.stringContaining('have the title "index". Send the id of the one you mean'),
    expect.stringContaining('concepts.1.key: "a" is there twice'),
    expect.stringContaining('concepts.2: "a" is there twice'),
    expect.stringMatching(/no kind "is used with", "belongs to", only .*"is part of".*"uses"/),
    expect.stringContaining('connections.0.target: "nowhere" is no concept'),
  ]);

  const itself = { ...KAFKA, connections: [{ source: 'group', target: 'Nhóm tiêu dùng' }] };
  expect((await create(itself)).error).toContain('connections.0.targetId: a concept cannot be');
  expect((await create({ ...KAFKA, topicIds: ['top_no'] })).error).toContain('concepts.0.topicIds');
  expect((await create({ ...KAFKA, boardId: 'brd_no' })).error).toContain('either `newBoard` or');
  expect((await create({ ...KAFKA, newBoard: undefined, boardId: 'brd_no' })).error).toContain(
    'no board "brd_no"',
  );
  const long = KAFKA.concepts.map((concept) => ({ ...concept, markdown: 'á'.repeat(12_000) }));
  expect((await create({ ...KAFKA, concepts: long })).error).toContain('30000 is the most');
  for (const id of twins) expect(error).toContain(id);
  expect(await count('/concepts')).toBe(2);
  expect(await count('/boards')).toBe(0);
});

it('creates nothing twice when the answer was lost, but does it again when it was deleted', async () => {
  const first = await create(KAFKA);
  const { repeated, ...second } = await create({ ...KAFKA, job: 'In other words' });
  expect(second).toEqual(first);
  expect(repeated).toContain('Nothing was done a second time');
  expect(await count('/boards')).toBe(1);

  await program.ask('DELETE', `/boards/${first.board.id}`);
  const third = await create(KAFKA);
  expect(third.repeated).toBeUndefined();
  expect(third.board.id).not.toBe(first.board.id);
  expect(third.created.concepts).toEqual([]);
});

it('is refused for an AI that may only read', async () => {
  const reader = await startWriter('read');
  expect((await reader.use('create_graph', KAFKA)).error).toMatch(/read/i);
  expect(await count('/concepts')).toBe(0);
});
