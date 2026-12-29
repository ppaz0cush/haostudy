import { centerOf, emptySpot, expect, node, openBoard, test, visit } from '../e2e/fixtures';
import { report, RUNS, timeToFrame } from './measure';

interface Size {
  /** The key and the name of a board, and how many nodes it has. */
  board: string;
  boardName: string;
  nodes: number;
  questions: number;
}

/** The interactions that must feel immediate, with as much data as `size` says. */
export function measureInteractions({ board, boardName, nodes, questions }: Size): void {
  test('creating a concept on a board', async ({ page }) => {
    await openBoard(page, board);
    const canvas = (await page.locator('.react-flow').boundingBox())!;
    const times: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      // Above the board's content, where neither nodes nor notifications are in the way.
      await page.mouse.dblclick(canvas.x + 40 + run * 120, canvas.y + 16);
      await page.keyboard.type(`Measured concept ${run}`);
      times.push(
        await timeToFrame(
          page,
          'keydown',
          { selector: '.react-flow__node', text: `Measured concept ${run}` },
          () => page.keyboard.press('Enter'),
        ),
      );
    }
    report(`Create a concept on a board with ${nodes} nodes`, times, 50);
  });

  test('opening a context menu', async ({ page }) => {
    await openBoard(page, board);
    const times: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      const target = await centerOf(node(page, 'redis'));
      times.push(
        await timeToFrame(page, 'contextmenu', { selector: '[role=menu]' }, () =>
          page.mouse.click(target.x, target.y, { button: 'right' }),
        ),
      );
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    report('Open the context menu of a node', times, 50);
  });

  test('opening a cached document', async ({ page }) => {
    await page.goto('/knowledge');
    await page.getByLabel('Filter concepts').fill('redis cluster');
    const link = page.getByRole('grid').getByRole('link', { name: 'Redis Cluster', exact: true });
    const times: number[] = [];
    for (let run = 0; run <= RUNS; run++) {
      const time = await timeToFrame(
        page,
        'click',
        { selector: '.bn-editor', text: 'No proxy is involved' },
        () => link.click(),
      );
      // The first run loads the document; only later ones use the cache.
      if (run > 0) times.push(time);
      await page.keyboard.press('Escape');
      await expect(page.locator('.bn-editor')).toHaveCount(0);
    }
    report('Open a cached document in the side panel', times, 100);
  });

  test('filtering all questions', async ({ page }) => {
    await page.goto('/questions');
    const field = page.getByLabel('Filter questions');
    const grid = page.getByRole('grid', { name: 'Questions' });
    const all = await grid.getAttribute('aria-rowcount');
    expect(Number(all)).toBeGreaterThan(questions);
    const times: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      await field.focus();
      times.push(
        await timeToFrame(
          page,
          'input',
          { selector: `[role=grid][aria-rowcount]:not([aria-rowcount="${all}"])` },
          () => page.keyboard.type('r'),
        ),
      );
      await field.fill('');
      await expect(grid).toHaveAttribute('aria-rowcount', all!);
    }
    report(`Filter ${questions} questions`, times, 100);
  });

  test('searching in all texts', async ({ page }) => {
    await visit(page, '/boards');
    const field = page.getByRole('combobox', { name: 'Search' });
    const times: number[] = [];
    for (let run = 0; run <= RUNS; run++) {
      await page.keyboard.press('Control+k');
      await expect(field).toBeFocused();
      const time = await timeToFrame(page, 'input', { selector: '[role=option] mark' }, () =>
        page.keyboard.insertText('proxy involved'),
      );
      // The first search after an import prepares all texts.
      if (run > 0) times.push(time);
      await page.keyboard.press('Escape');
      await expect(field).toHaveCount(0);
    }
    report('Find words in all texts', times, 300);
  });

  test('returning to a board', async ({ page }) => {
    await openBoard(page, board);
    const times: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      await page.getByRole('link', { name: 'Boards', exact: true }).click();
      await page.getByLabel('Filter boards').fill(boardName);
      const link = page.getByRole('row', { name: boardName }).getByRole('link');
      await expect(link).toBeVisible();
      times.push(
        await timeToFrame(page, 'click', { selector: '.react-flow__node', count: nodes }, () =>
          link.click(),
        ),
      );
    }
    report(`Restore a board with ${nodes} nodes`, times, 100);
  });

  test('moving the canvas', async ({ page }) => {
    await openBoard(page, board);
    const start = await emptySpot(page);
    await page.evaluate(() => {
      const frames: number[] = [];
      let previous = performance.now();
      const loop = (now: number) => {
        frames.push(now - previous);
        previous = now;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      (window as { frameTimes?: number[] }).frameTimes = frames;
    });
    const gesture = async (from: { x: number; y: number }, down = -1) => {
      await page.evaluate(
        () => void ((window as { frameTimes?: number[] }).frameTimes!.length = 0),
      );
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let step = 1; step <= 90; step++) {
        await page.mouse.move(
          from.x + Math.sin(step / 8) * 160,
          from.y + down * Math.abs(Math.sin(step / 11)) * 200,
        );
      }
      await page.mouse.up();
      return page.evaluate(() =>
        (window as unknown as { frameTimes: number[] }).frameTimes.slice(1),
      );
    };
    const moved: [string, number[]][] = [
      ['Pan the canvas (frame time)', await gesture(start)],
      ['Drag a node (frame time)', await gesture(await centerOf(node(page, 'redis')))],
    ];
    // Around everything, which is the most that can be dragged at once.
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Shift+F');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+1');
    await page.waitForTimeout(600);
    // Close to the edge, the canvas would move as well.
    for (let step = 0; step < 2; step++) {
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await page.waitForTimeout(200);
    }
    const title = await centerOf(page.locator('.canvas-frame-title'));
    moved.push(['Drag a frame with all nodes (frame time)', await gesture(title, 1)]);
    for (const [name, frames] of moved) {
      report(name, frames, 17.5);
      const slow = frames.filter((time) => time > 34).length;
      expect(slow / frames.length, `${name}: share of dropped frames`).toBeLessThan(0.05);
    }
  });
}
