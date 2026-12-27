import type { Page } from '@playwright/test';
import { expect, reload, test, visit, waitUntilSaved } from './fixtures';

/** "Fan out invoices" has an answer and three reviews. */
const QUESTION = '/questions/qst_rabbitmq-13';

const editor = (page: Page) =>
  page.getByRole('article', { name: 'Your attempt' }).locator('.bn-editor');
const written = (page: Page) => page.getByRole('region', { name: 'Your attempt' });
const answer = (page: Page) => page.getByRole('region', { name: 'What to compare with' });
const clock = (page: Page) => page.getByRole('timer', { name: 'Time taken' });
const unfinished = (page: Page) => page.getByRole('list', { name: 'Unfinished attempts' });

async function begin(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start a full attempt' }).click();
  await expect(editor(page)).toBeFocused();
}

/** Without waiting. In small steps, because a longer gap is a break, which the clock leaves out. */
async function letPass(page: Page, minutes: number): Promise<void> {
  for (let passed = 0; passed < minutes; passed++) await page.clock.fastForward('01:00');
}

/** A complete problem, practised as in the interview: room, a clock, and the comparison with the answer. */
test.describe('a full attempt', () => {
  test('is written, interrupted, continued, compared, rated and found again', async ({ page }) => {
    await visit(page, QUESTION);
    await begin(page);
    await page.keyboard.type('# Requirements');
    await page.keyboard.press('Enter');
    await page.keyboard.type('An exchange');
    await expect(editor(page).getByRole('heading', { name: 'Requirements' })).toBeVisible();
    await reload(page);
    await expect(editor(page)).toContainText('An exchange');

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(unfinished(page)).toContainText('Unfinished attempt');
    await unfinished(page).getByRole('button', { name: 'Continue' }).click();
    // Goes on behind the last letter.
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type(' of type fanout');
    await expect(editor(page)).toContainText('An exchange of type fanout');

    await page.keyboard.press('Control+Enter');
    await expect(written(page)).toContainText('An exchange of type fanout');
    await expect(answer(page).getByRole('region', { name: 'Answer' })).not.toBeEmpty();
    await page.getByLabel('Note').fill('Forgot the dead letters');
    await page.getByRole('button', { name: 'Partial' }).click();
    await expect(page.getByRole('button', { name: 'Partial', pressed: true })).toBeVisible();
    // Whoever thinks again corrects the review instead of adding one.
    await page.getByRole('button', { name: 'Weak' }).click();
    await waitUntilSaved(page);

    await page.goto(QUESTION);
    await expect(page.getByText('4 times in total')).toBeVisible();
    await expect(unfinished(page)).toHaveCount(0);
    await page.getByRole('button', { name: /Reveal answer/ }).click();
    await expect(page.getByText('Forgot the dead letters')).toBeVisible();
    await page.getByRole('link', { name: 'Attempt, under 1 min' }).click();
    await expect(written(page)).toContainText('An exchange of type fanout');
    await expect(page.getByText('Rated “Weak”')).toBeVisible();
    // It says how it was on that day, whatever is pressed now.
    await page.keyboard.press('5');
    await expect(page.getByText('Rated “Weak”')).toBeVisible();
  });

  test('can be thrown away and brought back, and leaves nothing behind when nothing was written', async ({
    page,
  }) => {
    await visit(page, QUESTION);
    await begin(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start a full attempt' })).toBeVisible();
    await expect(unfinished(page)).toHaveCount(0);

    await begin(page);
    await page.keyboard.type('Bindings');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await unfinished(page).getByRole('button', { name: 'Throw away' }).click();
    await expect(unfinished(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).last().click();
    await unfinished(page).getByRole('button', { name: 'Continue' }).click();
    await expect(editor(page)).toContainText('Bindings');
  });

  test('has a clock that goes on after a reload, says when the time is over, and stops nobody', async ({
    page,
  }) => {
    await page.clock.install();
    await visit(page, QUESTION);
    await begin(page);
    await page.getByRole('button', { name: 'Time taken / 45:00' }).click();
    await page.getByRole('menuitem', { name: '15 minutes' }).click();
    await letPass(page, 14);
    await expect(clock(page)).toHaveText(/^14:/);
    await expect(page.getByText('Time is up')).toHaveCount(0);
    await reload(page);
    await expect(clock(page)).toHaveText(/^14:/);

    await letPass(page, 1);
    await expect(page.getByText('Time is up')).toBeVisible();
    await expect(page.getByRole('status').getByText('15 minutes are over')).toBeAttached();
    await editor(page).click();
    await page.keyboard.type('Still writing');
    await expect(editor(page)).toContainText('Still writing');

    // The clock stands still while he compares.
    await page.getByRole('button', { name: /^Compare/ }).click();
    await expect(written(page)).toContainText('took 15 min, planned 15 min');
    await letPass(page, 5);
    await expect(written(page)).toContainText('took 15 min, planned 15 min');
  });

  test('is a part of a practice session, which goes on after the rating', async ({ page }) => {
    await visit(page, '/questions');
    await page.getByLabel('Filter questions').fill('rabbitmq');
    await page.getByRole('button', { name: 'Practice these' }).click();
    await expect(page.getByText(/^1 \/ /)).toBeVisible();
    await page.keyboard.type('Exchanges, * and #');
    await begin(page);
    await expect(editor(page)).toContainText('Exchanges, * and #');
    await page.keyboard.type(', and queues');
    await reload(page);
    await expect(editor(page)).toContainText('Exchanges, * and #, and queues');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Enter');
    // The keys for rating only work once it is asked for, which takes a moment on a slow computer.
    await expect(page.getByRole('group', { name: 'How well did you recall it?' })).toBeVisible();
    await page.keyboard.press('4');
    await expect(page.getByText(/^2 \/ /)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Your attempt' })).toHaveValue('');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('button', { name: 'Good', pressed: true })).toBeVisible();
    await expect(unfinished(page)).toHaveCount(0);
  });

  test('survives that its rating is taken back', async ({ page }) => {
    await visit(page, QUESTION);
    await begin(page);
    await page.keyboard.type('Bindings');
    await page.getByRole('button', { name: /^Compare/ }).click();
    await page.getByRole('button', { name: 'Fluent' }).click();
    await page.getByRole('button', { name: 'Undo rating' }).click();
    await expect(page.getByRole('button', { name: 'Fluent', pressed: true })).toHaveCount(0);
    await reload(page);
    await page.getByRole('button', { name: 'Back to writing' }).click();
    await expect(editor(page)).toContainText('Bindings');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText('3 times in total')).toBeVisible();
    await expect(unfinished(page)).toBeVisible();
  });

  test('stands next to the answer, or above it when there is no room', async ({ page }) => {
    await visit(page, QUESTION);
    await begin(page);
    await page.keyboard.type('Bindings');
    await page.getByRole('button', { name: /^Compare/ }).click();
    const places = async () => {
      const [left, right] = [await written(page).boundingBox(), await answer(page).boundingBox()];
      return { mine: left!, stored: right! };
    };
    const wide = await places();
    expect(wide.mine.y).toBe(wide.stored.y);
    expect(wide.stored.x).toBeGreaterThanOrEqual(wide.mine.x + wide.mine.width);

    await page.setViewportSize({ width: 800, height: 700 });
    await expect(async () => {
      const narrow = await places();
      expect(narrow.mine.x).toBe(narrow.stored.x);
      expect(narrow.stored.y).toBeGreaterThanOrEqual(narrow.mine.y + narrow.mine.height);
    }).toPass();
  });

  test('is the same text in a second tab', async ({ page, context }) => {
    await visit(page, QUESTION);
    await begin(page);
    await page.keyboard.type('From the first tab');
    await waitUntilSaved(page);
    const second = await context.newPage();
    await second.goto(page.url());
    await expect(editor(second)).toContainText('From the first tab');
    await editor(second).click();
    await second.keyboard.press('Control+End');
    await second.keyboard.type(', and from the second');
    await waitUntilSaved(second);
    await expect(editor(page)).toContainText('From the first tab, and from the second');
  });

  test('is not found as if it was knowledge', async ({ page }) => {
    await visit(page, QUESTION);
    await begin(page);
    await page.keyboard.type('Zanzibarquorum');
    await waitUntilSaved(page);
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Zanzibarquorum');
    await expect(page.getByText('Nothing found for')).toBeVisible();
  });
});
