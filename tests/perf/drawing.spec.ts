import { drag, expect, test } from '../e2e/fixtures';
import { addStoredBlocks, createElsewhere, drawingWith } from '../e2e/stored';
import type { Drawn } from '../../server/testing/scene';
import { moveServerFarAway, report, RUNS, scriptPerStep, timeToFrame } from './measure';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({ allowErrors: /unload is not allowed/ });

/** Boxes with words, and an arrow from each to the next one: a thousand elements, which is more than a person draws. */
const COLUMNS = 22;
const STEPS = 40;
const BOXES = Array.from({ length: 340 }, (_, index): Drawn[] => {
  const x = (index % COLUMNS) * 280;
  const y = Math.floor(index / COLUMNS) * 150;
  const box = { id: `box-${index}`, words: 'Hàng đợi', x, y };
  if (index % COLUMNS === COLUMNS - 1 || index === 339) return [box];
  const ends = { from: box.id, to: `box-${index + 1}` };
  const line = { x: x + 205, y: y + 40, width: 70, height: 0 };
  return [box, { id: `arrow-${index}`, type: 'arrow', ...line, ...ends }];
}).flat();

test('drawing where a thousand elements are', async ({ page, server }) => {
  await createElsewhere(server, 'drawings', drawingWith('drw_measured', BOXES));
  const props = { drawingId: 'drw_measured' };
  await addStoredBlocks(server, 'cpt_raft', [
    { id: 'b_measured', type: 'drawing', props, children: [] },
  ]);
  await moveServerFarAway(page);
  await page.goto('/concepts/cpt_raft');
  const canvas = page.locator('canvas.interactive');
  const drawing = page.getByRole('button', { name: /^Open drawing/ });
  const tools = '.excalidraw [data-testid="toolbar-rectangle"]';

  const switching: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const time = await timeToFrame(page, 'click', { selector: tools }, () => drawing.click());
    // The first time, the engine is loaded.
    if (run > 0) switching.push(time);
    if (run === RUNS - 1) break;
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.locator(tools)).toHaveCount(0);
    // The picture is made.
    await page.waitForTimeout(700);
  }
  report('Open a drawing with 1000 elements', switching, 100);

  const { x, y, width, height } = (await canvas.boundingBox())!;
  const middle = { x: x + width / 2, y: y + height / 2 };
  await page.keyboard.press('r');
  await drag(page, { x: x + 400, y: y + 80 }, { x: x + 520, y: y + 130 });
  // The box is selected now, and what can be done with it follows it in every frame.
  await expect(page.getByRole('toolbar', { name: 'Shape' })).toBeVisible();
  await page.waitForTimeout(2000);
  await page.mouse.move(middle.x, middle.y);
  await page.evaluate(() => {
    const counted = window as unknown as { stored: number };
    counted.stored = 0;
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...given) {
      counted.stored += 1;
      store.apply(this, given);
    };
  });
  const scrolling: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const down = run % 2 === 0 ? 12 : -12;
    scrolling.push(await scriptPerStep(page, STEPS, () => page.mouse.wheel(0, down)));
  }
  report('Scroll it with something selected (script)', scrolling, 4);
  // Its place is remembered when it rests, and not in every frame.
  const stored = await page.evaluate(() => (window as unknown as { stored: number }).stored);
  expect(stored, 'how often something was stored').toBeLessThan((RUNS * STEPS) / 10);
});
