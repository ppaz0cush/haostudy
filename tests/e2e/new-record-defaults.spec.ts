import type { Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const header = (page: Page, name: string) => page.getByRole('columnheader', { name, exact: true });
const property = (page: Page, panel: string, name: string) =>
  page.getByRole('complementary', { name: panel }).getByRole('button', { name });

async function choose(page: Page, column: string, noun: string, value: string) {
  await header(page, column).click({ button: 'right' });
  await page.getByRole('menuitem', { name: `Default for new ${noun}` }).click();
  await page.getByRole('menuitem', { name: value }).click();
}

async function create(page: Page, noun: string, title: string) {
  await page.getByRole('button', { name: `New ${noun}` }).click();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
}

test('new concepts begin with the defaults, also after a reload and in a tab that was open', async ({
  page,
  context,
}) => {
  await page.goto('/knowledge');
  const other = await context.newPage();
  await other.goto('/knowledge');
  await expect(header(other, 'Status')).toBeVisible();

  await choose(page, 'Status', 'concepts', 'Learning');
  await choose(page, 'Priority', 'concepts', 'High');
  await header(page, 'Topics').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Default for new concepts' }).click();
  await page.getByRole('combobox', { name: 'Topics' }).fill('Redis');
  await page.getByRole('option', { name: 'Redis', exact: true }).click();
  await page.keyboard.press('Escape');

  await reload(page);
  for (const [tab, title] of [
    [page, 'Bitemporal data'],
    [other, 'Hinted handoff'],
  ] as const) {
    await create(tab, 'concept', title);
    await expect(property(tab, 'Concept', 'Status')).toContainText('Learning');
    await expect(property(tab, 'Concept', 'Priority')).toContainText('high');
    await expect(property(tab, 'Concept', 'Topics')).toContainText('Redis');
  }
});

test('the confidence of new questions can be emptied again', async ({ page }) => {
  await page.goto('/questions');
  await choose(page, 'Confidence', 'questions', 'Partial');
  await create(page, 'question', 'What is a fencing token?');
  await expect(property(page, 'Question', 'Confidence')).toContainText('Partial');
  await page.keyboard.press('Escape');
  await choose(page, 'Confidence', 'questions', 'Not rated');
  await create(page, 'question', 'What is a lease?');
  await expect(property(page, 'Question', 'Confidence')).toContainText('Not rated');
});

test('a new board begins with the default priority and topics', async ({ page }) => {
  await page.goto('/boards');
  await choose(page, 'Priority', 'boards', 'High');
  await header(page, 'Topics').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Default for new boards' }).click();
  await page.getByRole('combobox', { name: 'Topics' }).fill('Redis');
  await page.getByRole('option', { name: 'Redis', exact: true }).click();
  await page.keyboard.press('Escape');
  await create(page, 'board', 'Failover');
  await expect(page).toHaveURL(/boards\/brd_/);
  await page.goto('/boards');
  const row = page.getByRole('row', { name: /Failover/ });
  await expect(row).toContainText('Redis');
  await expect(row).toContainText('high');
});
