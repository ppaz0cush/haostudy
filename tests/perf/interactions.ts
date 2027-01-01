import { centerOf, expect, test, visit } from '../e2e/fixtures';
import { report, RUNS, scriptPerStep, timeToFrame } from './measure';

interface Size {
  /** At least so many concepts are there. */
  concepts: number;
  /** How many milliseconds scripts may take for one step of a movement. */
  script: number;
}

/** The interactions that must feel immediate, with as much data as `size` says. */
export function measureInteractions({ concepts, script }: Size): void {
  test('opening a context menu', async ({ page }) => {
    await visit(page, '/folders/fol_everything');
    const link = page.getByRole('grid').getByRole('link').first();
    const times: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      const target = await centerOf(link);
      times.push(
        await timeToFrame(page, 'contextmenu', { selector: '[role=menu]' }, () =>
          page.mouse.click(target.x, target.y, { button: 'right' }),
        ),
      );
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    report('Open the context menu of a row', times, 50);
  });

  test('opening a cached document', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    await page.getByLabel('Filter by name').fill('rate limiter');
    const link = page.getByRole('grid').locator('a[href$="/cpt_rate-limiter"]');
    const times: number[] = [];
    for (let run = 0; run <= RUNS; run++) {
      const time = await timeToFrame(
        page,
        'click',
        { selector: '.bn-editor', text: 'Allows each user' },
        () => link.click(),
      );
      // The first run loads the document; only later ones use the cache.
      if (run > 0) times.push(time);
      await page.keyboard.press('Escape');
      await expect(page.locator('.bn-editor')).toHaveCount(0);
    }
    report('Open a cached document in the side panel', times, 100);
  });

  test('filtering all concepts', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    const field = page.getByLabel('Filter by name');
    const grid = page.getByRole('grid');
    const all = await grid.getAttribute('aria-rowcount');
    expect(Number(all)).toBeGreaterThan(concepts);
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
    report(`Filter ${concepts} concepts`, times, 100);
  });

  test('searching in all texts', async ({ page }) => {
    await visit(page, '/trash');
    const field = page.getByRole('combobox', { name: 'Search' });
    const times: number[] = [];
    for (let run = 0; run <= RUNS; run++) {
      await page.keyboard.press('Control+k');
      await expect(field).toBeFocused();
      const time = await timeToFrame(page, 'input', { selector: '[role=option] mark' }, () =>
        page.keyboard.insertText('allows user'),
      );
      // The first search after an import prepares all texts.
      if (run > 0) times.push(time);
      await page.keyboard.press('Escape');
      await expect(field).toHaveCount(0);
    }
    report('Find words in all texts', times, 300);
  });

  test('scrolling in a table', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    const grid = page.getByRole('grid');
    await expect(grid.getByRole('row').nth(5)).toBeVisible();
    const { x, y } = await centerOf(grid);
    await page.mouse.move(x, y);
    const times: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      const down = run % 2 === 0 ? 40 : -40;
      times.push(await scriptPerStep(page, 30, () => page.mouse.wheel(0, down)));
    }
    report(`Scroll a table with ${concepts} rows (script)`, times, script);
  });
}
