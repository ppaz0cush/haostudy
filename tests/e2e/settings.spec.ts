import { expect, node, openBoard, reload, test } from './fixtures';

test.describe('settings', () => {
  test('the theme applies at once and is remembered', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await reload(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('what is chosen on one computer applies on the others', async ({ page, browser }) => {
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Light' }).click();
    await page.getByRole('switch', { name: 'Show grid' }).click();
    const cookies = await page.context().cookies();
    const other = await browser.newContext({ storageState: { cookies, origins: [] } });
    const elsewhere = await other.newPage();
    await elsewhere.goto(page.url());
    await expect(elsewhere.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(elsewhere.getByRole('switch', { name: 'Show grid' })).not.toBeChecked();

    // Coming back to the first one is enough to see what was changed in the meantime.
    await elsewhere.getByRole('radio', { name: 'System' }).click();
    await elsewhere.getByRole('radio', { name: 'Dark' }).click();
    await expect(elsewhere.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark', { timeout: 500 });
    }).toPass();
    await other.close();
  });

  test('topics are renamed, reordered, and deleted without losing their content', async ({
    page,
  }) => {
    await page.goto('/settings/topics');
    const topics = page.getByRole('region', { name: 'Topics' }).getByRole('listitem');
    await topics.nth(1).getByLabel('Topic name').fill('Apache Kafka');
    await topics.nth(1).getByLabel('Topic name').press('Enter');
    await page.getByRole('button', { name: 'Actions for Apache Kafka' }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(topics.first().getByLabel('Topic name')).toHaveValue('Apache Kafka');

    await page.getByRole('button', { name: 'Actions for Apache Kafka' }).click();
    await page.getByRole('menuitem', { name: 'Delete topic' }).click();
    await expect(topics.first().getByLabel('Topic name')).toHaveValue('Redis');
    await page.goto('/concepts/cpt_kafka-topic');
    await expect(page.getByLabel('Title')).toHaveValue('Kafka Topic');
  });

  test('a new kind of connection can be used on a board', async ({ page }) => {
    await page.goto('/settings/relationships');
    await page.getByRole('button', { name: 'Add kind' }).click();
    const wording = page.getByLabel('Wording', { exact: true }).last();
    await wording.fill('replaces');
    await wording.press('Enter');
    await reload(page);

    await openBoard(page, 'redis-overview');
    await node(page, 'valkey').click();
    await page.keyboard.press('r');
    await page.getByLabel('Kind of connection').selectOption({ label: 'replaces …' });
    await page.getByRole('combobox', { name: 'Which concept?' }).fill('memcached');
    await page.keyboard.press('Enter');
    await expect(page.locator('.relationship-strong')).toContainText('replaces');
  });
});
