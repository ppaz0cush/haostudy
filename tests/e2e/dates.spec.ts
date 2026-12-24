import type { Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const chooseDates = async (page: Page, dates: { Created?: string; Modified?: string }) => {
  for (const [label, value] of Object.entries(dates))
    await page.getByLabel(label).last().fill(value);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
};

test.describe('dates', () => {
  test('of a concept can be changed, undone, and last until the next edit', async ({ page }) => {
    await page.goto('/concepts/cpt_redis');
    const created = page.getByRole('button', { name: 'Created', exact: true });
    const modified = page.getByRole('button', { name: 'Modified', exact: true });
    const before = await created.textContent();
    await created.click();
    await chooseDates(page, { Created: '2020-03-04T10:30', Modified: '2021-05-06T11:45' });
    await expect(created).toHaveText('Mar 4, 2020');
    await expect(modified).toHaveText('May 6, 2021');

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(created).toHaveText(before!);

    await modified.click();
    await chooseDates(page, { Created: '2020-03-04T10:30', Modified: '2021-05-06T11:45' });
    await reload(page);
    await expect(modified).toHaveText('May 6, 2021');
    await page.getByLabel('Description').fill('Edited after changing the dates.');
    await page.keyboard.press('Enter');
    await expect(modified).toHaveText('just now');
    await expect(created).toHaveText('Mar 4, 2020');
  });

  test('that make no sense cannot be saved', async ({ page }) => {
    await page.goto('/questions/qst_redis-01');
    await page.getByRole('button', { name: 'Created', exact: true }).click();
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await page.getByLabel('Created').last().fill('2099-01-01T00:00');
    await expect(page.getByText('This date is in the future.')).toBeVisible();
    await expect(save).toBeDisabled();
    await page.getByLabel('Created').last().fill('2021-01-01T00:00');
    await page.getByLabel('Modified').last().fill('2020-01-01T00:00');
    await expect(page.getByText('It cannot be modified before it was created.')).toBeVisible();
    await expect(save).toBeDisabled();
  });

  test('can be changed in the tables and for boards', async ({ page }) => {
    await page.goto('/questions');
    const cell = page.getByRole('grid').getByRole('row').nth(1).getByRole('gridcell').last();
    await cell.click();
    await chooseDates(page, { Created: '2019-02-03T08:00' });
    // The table is sorted by this date, so the question is the last one now.
    await expect(page.getByText('Changed the dates')).toBeVisible();

    await page.goto('/boards');
    const row = page.getByRole('row', { name: /Redis Overview/i });
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Change dates' }).click();
    await expect(page.getByLabel('Created').last()).toBeFocused();
    await chooseDates(page, { Created: '2018-07-08T09:00' });
    await expect(row).toContainText('Jul 8, 2018');
  });
});
