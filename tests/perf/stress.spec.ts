import { expect, test } from '../e2e/fixtures';
import { addStoredBlocks } from '../e2e/stored';
import { measureInteractions } from './interactions';
import { report, RUNS, timeToFrame } from './measure';

/** With what many years of use could lead to. Everything should still feel immediate. */
test.use({ dataset: 'stress' });

measureInteractions({
  concepts: 2000,
  script: 6,
});

test('typing in a very long document', async ({ page, server }) => {
  const blocks = Array.from({ length: 1500 }, (_, index) => ({
    id: `b_${index}`,
    type: 'paragraph',
    props: {},
    content: [{ type: 'text', text: `Đoạn ${index}: `.padEnd(200, 'words '), styles: {} }],
    children: [],
  }));
  await addStoredBlocks(server, 'cpt_raft', blocks);
  await page.goto('/concepts/cpt_raft');
  const editor = page.locator('.bn-editor');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.locator('p').nth(20).click();
  const times: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const text = '#'.repeat(run + 1);
    times.push(
      await timeToFrame(page, 'keydown', { selector: '.bn-editor', text }, () =>
        page.keyboard.type('#'),
      ),
    );
  }
  report('Type a letter in a document with 1,500 blocks', times, 50);
});
