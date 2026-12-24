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
