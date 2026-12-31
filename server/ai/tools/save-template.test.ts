import { expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram } from '../../testing/program';

it('gives a template topics, and replaces them only when it says what it has seen', async () => {
  const program = await startProgram();
  const ai = await startAi('write');
  const [design, backend] = [
    await program.create('/topics', { name: 'Thiết kế 🧭' }),
    await program.create('/topics', { name: 'Backend' }),
  ];
  const topicIds = [design, backend];
  const { id } = await ai.ask('save_template', { job: 'Design', name: 'Problem', topicIds });
  const { metadata } = await ai.ask('fetch', { id });
  expect(metadata).toMatchObject({
    topics: [
      { id: design, name: 'Thiết kế 🧭' },
      { id: backend, name: 'Backend' },
    ],
  });
  const change = { job: 'Design', id, topicIds: [backend] };
  await expect(ai.ask('save_template', change)).rejects.toThrow('topicIds can overwrite');
  const { version } = metadata as { version: string };
  await ai.ask('save_template', { ...change, version });
  expect(await program.ask('GET', `/templates/${id as string}`)).toMatchObject({
    name: 'Problem',
    topicIds: [backend],
  });
});
