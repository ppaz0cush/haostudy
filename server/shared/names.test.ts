import { beforeEach, expect, it } from 'vitest';
import { concept } from '../testing/records';
import { startProgram, type Program } from '../testing/program';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

interface Answer {
  id: string;
  title: string;
  error?: { code: string; message: string };
}
const make = (title: string) => program.ask<Answer>('POST', '/concepts', { title });
const titles = async () =>
  (await program.ask<{ items: Answer[] }>('GET', '/concepts?limit=100')).items
    .map(({ title }) => title)
    .toSorted();

/** As the keyboard of Windows writes Vietnamese: "ê" and the accent apart. */
const halfComposed = 'Thu\u00EA\u0301';

it.each([
  ['Kafka', '  kAFKA '],
  ['Đồng bộ dữ liệu', 'đỒNG  BỘ dữ\nliệu'],
  ['Đồng bộ dữ liệu'.normalize('NFD'), 'ĐỒNG BỘ DỮ LIỆU'],
  [halfComposed, 'THUẾ'],
  ['Consumer\u00A0group', 'consumer group'],
  ['分布式', '分布式'],
  ['Consumer\u202Fgroup', 'consumer group'],
  ['İstanbul', 'i\u0307stanbul'],
  ['100% _done_ 🎉', '100% _DONE_ 🎉'],
  [
    `${'A very long name that goes on and on, '.repeat(6)}end`,
    `${'a very long name that goes on and on, '.repeat(6)}END`,
  ],
])('%j is the same name as %j, and a program is told so', async (stored, sent) => {
  await program.store([concept('cpt_there', { title: stored })]);
  const { error } = await make(sent);
  expect(error?.message).toContain('"cpt_there"');

  const { id } = await make('Something else');
  const renamed = await program.ask<Answer>('PATCH', `/concepts/${id}`, { title: sent });
  expect(renamed.error?.message).toContain('"cpt_there"');
  expect((await program.ask<Answer>('PATCH', '/concepts/cpt_there', { title: sent })).error).toBe(
    undefined,
  );
});

it('another name of a concept is taken as well, and the concept is found by it', async () => {
  await program.store([
    concept('cpt_kubernetes', { title: 'Kubernetes', otherNames: ['K8s', 'Điều phối'] }),
    concept('cpt_pods', { title: 'Notes', topicIds: [] }),
  ]);
  const taken = async (method: string, path: string, content: object) =>
    (await program.ask(method, path, content)).error?.message;
  expect((await make('k8S')).error?.message).toBe(
    'body.title: "k8S" is another name of "Kubernetes", "cpt_kubernetes". No two concepts share a name, so change that one, or choose another name',
  );
  expect(await taken('PATCH', '/concepts/cpt_pods', { title: 'ĐIỀU PHỐI' })).toContain('another');
  for (const name of ['kubernetes', 'k8s']) {
    const change = { otherNames: ['Free', name] };
    expect(await taken('PATCH', '/concepts/cpt_pods', change)).toMatch(/^body.otherNames: .*cpt_k/);
  }
  const change = { title: 'k8s', otherNames: ['K8S', 'Điều phối', 'Kubernetes'] };
  expect(await program.ask('PATCH', '/concepts/cpt_kubernetes', change)).toMatchObject({
    title: 'k8s',
    otherNames: ['Điều phối', 'Kubernetes'],
  });

  await make('Kubernetes operator');
  const { items } = await program.ask<{ items: object[] }>('GET', '/search?query=kubernetes');
  expect(items).toMatchObject([
    { id: 'cpt_kubernetes', otherNames: ['Điều phối', 'Kubernetes'], foundIn: 'title' },
    { title: 'Kubernetes operator' },
  ]);
});

it('accents, one more word and the trash make no difference to anybody', async () => {
  await program.store([
    concept('cpt_ma', { title: 'má' }),
    concept('cpt_kafka', { title: 'Kafka' }),
  ]);
  for (const title of ['ma', 'mả', 'Kafka Streams'])
    expect((await make(title)).error).toBe(undefined);
  await program.ask('DELETE', '/concepts/cpt_kafka');
  expect((await make('kafka')).error).toBe(undefined);
});

it('what comes back from the trash gets the next number', async () => {
  await program.store([
    concept('cpt_kafka', { title: 'Kafka\nof LinkedIn' }),
    concept('cpt_second', { title: 'kafka (2) of linkedin' }),
  ]);
  await program.ask('DELETE', '/concepts/cpt_kafka');
  await make('Kafka of LinkedIn');
  const { entries } = await program.ask<{ entries: { step: string }[] }>(
    'GET',
    `/workspaces/${program.workspaceId}/trash`,
  );
  const title = 'Kafka (3)\nof LinkedIn';
  expect(await program.ask('POST', `/trash/${entries[0]!.step}/restore`)).toMatchObject({
    restored: [{ type: 'concept', id: 'cpt_kafka' }],
    renamed: [{ id: 'cpt_kafka', wanted: 'Kafka\nof LinkedIn', title }],
  });
  expect(await titles()).toEqual([title, 'Kafka of LinkedIn', 'kafka (2) of linkedin']);
});

it('undoing a job gives a name back only with a number when somebody else has it by now', async () => {
  await program.store([concept('cpt_kafka', { title: 'Kafka' })]);
  const job = { 'X-HaoStudy-Job': 'Rename' };
  await program.ask('PATCH', '/concepts/cpt_kafka', { title: 'Log' }, job);
  await program.store([concept('cpt_his', { title: 'kafka' })]);
  const { items } = await program.ask<{ items: { id: string; title: string }[] }>(
    'GET',
    '/ai-activity',
  );
  const { id } = items.find(({ title }) => title === 'Rename')!;
  expect(await program.ask('POST', `/ai-activity/${id}/undo`)).toMatchObject({
    left: 0,
    renamed: [{ id: 'cpt_kafka', wanted: 'Kafka', title: 'Kafka (2)' }],
  });
  expect(await titles()).toEqual(['Kafka (2)', 'kafka']);
});
