import type { Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const grid = (page: Page) => page.getByRole('grid', { name: 'Concepts' });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Concept' });

test.describe('knowledge', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/knowledge');
    await expect(grid(page)).toBeVisible();
  });

  test('a new concept keeps its properties and document after a reload', async ({ page }) => {
    await grid(page).focus();
    await page.keyboard.press('c');
    await page.keyboard.type('Phantom Reservation');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Title')).toHaveValue('Phantom Reservation');

    await panel(page).getByLabel('Description').fill('Two transactions break a rule together.');
    await panel(page).getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Learning' }).click();
    await panel(page).locator('.bn-editor').click();
    await page.keyboard.type('Snapshot isolation does not prevent it.');

    await reload(page);
    await expect(panel(page).getByLabel('Title')).toHaveValue('Phantom Reservation');
    await expect(panel(page).getByLabel('Description')).toHaveValue(
      'Two transactions break a rule together.',
    );
    await expect(panel(page).getByRole('button', { name: 'Status' })).toContainText('Learning');
    await expect(panel(page)).toContainText('Snapshot isolation does not prevent it.');
  });

  test('typing an existing name opens that concept instead of a duplicate', async ({ page }) => {
    await grid(page).focus();
    await page.keyboard.press('c');
    await page.keyboard.type('token bucket');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/cpt_token-bucket/);
  });

  test('a connection is shown at both of its ends', async ({ page }) => {
    await page.goto('/concepts/cpt_alert-fatigue');
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByLabel('Kind of connection').selectOption({ label: 'uses …' });
    await page.getByRole('combobox', { name: 'Which concept?' }).fill('observability');
    await page.keyboard.press('Enter');
    const connections = page.getByRole('region', { name: 'Connections' });
    await expect(connections.getByRole('link', { name: 'Observability' })).toBeVisible();

    await reload(page);
    await connections.getByRole('link', { name: 'Observability' }).click();
    await panel(page).getByRole('tab', { name: 'Connections' }).click();
    await expect(panel(page).getByRole('heading', { name: 'used by' })).toBeVisible();
    await expect(panel(page).getByRole('link', { name: 'Alert Fatigue' })).toBeVisible();
  });

  test('a changed view can be saved and restored', async ({ page }) => {
    await page.getByRole('button', { name: 'Filter by status' }).click();
    await page.getByRole('checkbox', { name: 'Needs review' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
    await page.getByLabel('View name').fill('To repeat');
    await page.keyboard.press('Enter');
    const saved = await grid(page).getAttribute('aria-rowcount');
    await page.getByRole('tab', { name: 'All concepts' }).click();
    await expect(grid(page)).not.toHaveAttribute('aria-rowcount', saved!);
    await reload(page);
    await page.getByRole('tab', { name: 'To repeat' }).click();
    await expect(grid(page)).toHaveAttribute('aria-rowcount', saved!);
  });

  test('deleting a concept removes it everywhere and can be undone', async ({ page }) => {
    await page.getByLabel('Filter concepts').fill('token bucket');
    await grid(page)
      .getByRole('row', { name: /Token Bucket/ })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete everywhere' }).click();
    await expect(page.getByText('No concept matches these filters')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(grid(page).getByRole('row', { name: /Token Bucket/ })).toBeVisible();
  });
});
