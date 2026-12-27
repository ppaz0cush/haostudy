import { expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram } from '../../testing/program';

it('an AI is told as long as something new was not searched yet', async () => {
  const program = await startProgram();
  // More than one search prepares at once.
  for (let at = 0; at < 3; at++) {
    await program.create('/concepts', {
      title: `Kafka ${at}`,
      document: { markdown: `Phần ${at} 🚀 `.repeat(3_000) },
    });
  }
  const { ask } = await startAi();
  const [first, list] = [
    await ask('search', { query: 'phần' }),
    await ask('list_records', { kind: 'concepts', text: 'kafka' }),
  ];
  expect(first.isIncomplete).toContain('Ask the same again');
  let last = list;
  for (let at = 0; at < 10 && last.isIncomplete; at++)
    last = await ask('search', { query: 'phần' });
  expect(last.isIncomplete).toBeUndefined();
  expect(last.total).toBe(3);
});
