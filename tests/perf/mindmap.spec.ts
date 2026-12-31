import { centerOf, expect, test } from '../e2e/fixtures';
import { storeMindmap } from '../e2e/stored';
import { report, RUNS, scriptPerStep, timeToFrame } from './measure';

const STEPS = 40;
const upTo = (count: number) => Array.from({ length: count }, (_, index) => index);
/** Ten main branches with five parts of five each: more than anybody can look at. */
const PARTS = upTo(10).flatMap((a) => [
  { id: `m${a}`, text: `Main ${a}`, parent: 'center', side: a % 2 ? 'left' : 'right' },
  ...upTo(5).flatMap((b) => [
    { id: `m${a}p${b}`, text: `Phần ${a}.${b}`, parent: `m${a}` },
    ...upTo(5).map((c) => ({
      id: `m${a}p${b}d${c}`,
      text: `Chi tiết ${a}.${b}.${c}`,
      parent: `m${a}p${b}`,
    })),
  ]),
]);

test('a mindmap with three hundred branches', async ({ page, server }) => {
  const board = { id: 'brd_measured', drawingId: 'drw_measured', name: 'Measured' };
  await storeMindmap(server, board, [{ id: 'center', text: 'Large' }, ...PARTS]);
  await page.goto('/boards/brd_measured');
  const map = page.getByRole('application', { name: 'Mindmap' });
  await expect(page.getByRole('radio', { name: 'Edit', exact: true })).toBeChecked();
  await expect(map.locator('.map-node')).toHaveCount(311);
  const branch = map.locator('.map-node').getByText('Main 4', { exact: true });

  const writing: number[] = [];
  await branch.click();
  await page.keyboard.press('Tab');
  for (let run = 0; run < RUNS; run++) {
    const selector = '.map-node textarea';
    writing.push(await timeToFrame(page, 'keydown', { selector }, () => page.keyboard.press('a')));
  }
  report('Write a letter on a mindmap with 300 branches', writing, 50);
  await page.keyboard.press('Escape');

  const from = await centerOf(branch);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y, { steps: 4 });
  await expect(map.locator('.mindmap-moving')).toBeVisible();
  const dragging: number[] = [];
  let step = 0;
  for (let run = 0; run < RUNS; run++) {
    dragging.push(
      await scriptPerStep(page, STEPS, () => {
        step += 1;
        return page.mouse.move(from.x + 20 + (step % 60), from.y + (step % 45));
      }),
    );
  }
  await page.mouse.up();
  report('Drag one of its main branches (script)', dragging, 5);
});
