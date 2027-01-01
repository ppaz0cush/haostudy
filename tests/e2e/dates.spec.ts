import type { Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const chooseDates = async (page: Page, dates: { Created?: string; Modified?: string }) => {
  for (const [label, value] of Object.entries(dates))
    await page.getByLabel(label).last().fill(value);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
};

const openDates = async (page: Page) => {
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Created and modified…' }).click();
};
const field = (page: Page, name: 'Created' | 'Modified') => page.getByLabel(name).last();

test.describe('dates', () => {
  test('of a concept can be changed, undone, and last until the next edit', async ({ page }) => {
    await page.goto('/concepts/cpt_cache');
    await openDates(page);
    const before = await field(page, 'Created').inputValue();
    await chooseDates(page, { Created: '2020-03-04T10:30', Modified: '2021-05-06T11:45' });
    await page.getByRole('button', { name: 'Undo' }).click();
    await openDates(page);
    await expect(field(page, 'Created')).toHaveValue(before);
    await chooseDates(page, { Created: '2020-03-04T10:30', Modified: '2021-05-06T11:45' });
    await reload(page);
    await openDates(page);
    await expect(field(page, 'Created')).toHaveValue('2020-03-04T10:30');
    await expect(field(page, 'Modified')).toHaveValue('2021-05-06T11:45');
    await page.keyboard.press('Escape');

    await page.getByRole('textbox', { name: 'Name' }).fill('Cache, edited');
    await page.keyboard.press('Enter');
    await openDates(page);
    await expect(field(page, 'Created')).toHaveValue('2020-03-04T10:30');
    await expect(field(page, 'Modified')).not.toHaveValue('2021-05-06T11:45');
  });

  test('that make no sense cannot be saved', async ({ page }) => {
    await page.goto('/concepts/cpt_cache');
    await openDates(page);
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await field(page, 'Created').fill('2099-01-01T00:00');
    await expect(page.getByText('This date is in the future.')).toBeVisible();
    await expect(save).toBeDisabled();
    await field(page, 'Created').fill('2021-01-01T00:00');
    await field(page, 'Modified').fill('2020-01-01T00:00');
    await expect(page.getByText('It cannot be modified before it was created.')).toBeVisible();
    await expect(save).toBeDisabled();
  });
});
