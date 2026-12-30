import type { Locator, Page } from '@playwright/test';
import { centerOf, drag, expect, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';

type Kind = 'Concepts' | 'Questions' | 'Boards';
const grid = (page: Page, kind: Kind = 'Concepts') => page.getByRole('grid', { name: kind });
const column = (page: Page, name: string, kind?: Kind) =>
  grid(page, kind).getByRole('row', { name, exact: true });
const cards = (area: Locator) => area.getByRole('gridcell');
const card = (area: Locator, title: string) => cards(area).filter({ hasText: title }).first();
const countOf = async (area: Locator) =>
  Number((await area.getByRole('rowheader').textContent())!.match(/\d+$/)![0]);
const showCards = (page: Page) => page.getByRole('radio', { name: 'Cards in columns' }).click();
const inView = (page: Page) => page.getByRole('dialog');

async function chooseColumns(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await inView(page).getByLabel('Columns', { exact: true }).selectOption({ label: name });
  await page.keyboard.press('Escape');
}

/** A column only has the cards that can be seen. */
async function scrollToEnd(area: Locator): Promise<void> {
  await area
    .getByRole('presentation')
    .first()
    .evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
}

async function dragCard(page: Page, from: Locator, to: Locator): Promise<void> {
  await from.scrollIntoViewIfNeeded();
  await drag(page, await centerOf(from), await centerOf(to));
}

test.describe('cards in columns', () => {
  test.beforeEach(async ({ page }) => {
    await visit(page, '/main/knowledge');
    await expect(grid(page)).toBeVisible();
    await showCards(page);
  });

  test('a card that is dragged gets the value of its new column, and Ctrl+Z takes it back', async ({
    page,
  }) => {
    await expect(grid(page).getByRole('row')).toHaveCount(4);
    const from = column(page, 'New');
    const to = column(page, 'Editing');
    const [before, there] = [await countOf(from), await countOf(to)];
    await dragCard(page, card(from, 'Valkey'), to);
    await expect(from.getByRole('rowheader')).toHaveText(`New${before - 1}`);
    await expect(card(to, 'Valkey')).toBeVisible();

    await reload(page);
    await expect(to.getByRole('rowheader')).toHaveText(`Editing${there + 1}`);
    await scrollToEnd(to);
    await expect(card(to, 'Valkey')).toBeVisible();
    await dragCard(page, card(to, 'Valkey'), from);
    await expect(from.getByRole('rowheader')).toHaveText(`New${before}`);
    await page.keyboard.press('Control+z');
    await expect(to.getByRole('rowheader')).toHaveText(`Editing${there + 1}`);
    // Dropping it where it was changes nothing.
    await dragCard(page, card(to, 'Valkey'), to);
    await expect(to.getByRole('rowheader')).toHaveText(`Editing${there + 1}`);
  });

  test('several cards move together, and the message takes all of them back', async ({ page }) => {
    const from = column(page, 'New');
    const to = column(page, 'Solid');
    const before = await countOf(from);
    await card(from, 'Valkey').click({ modifiers: ['Control'] });
    await card(from, 'HATEOAS').click({ modifiers: ['Control'] });
    await dragCard(page, card(from, 'Valkey'), to);
    await expect(from.getByRole('rowheader')).toHaveText(`New${before - 2}`);
    await expect(page.getByText('Moved 2 concepts to “Solid”')).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(from.getByRole('rowheader')).toHaveText(`New${before}`);
  });

  test('a topic is exchanged for another one, and the other topics stay', async ({ page }) => {
    await chooseColumns(page, 'Topic');
    const kafka = column(page, 'Kafka');
    await dragCard(page, card(kafka, 'Consumer Lag'), column(page, 'RabbitMQ'));
    const moved = card(column(page, 'RabbitMQ'), 'Consumer Lag');
    await expect(moved).toContainText('Observability');
    await expect(moved).not.toContainText('Kafka');
    await expect(card(kafka, 'Consumer Lag')).toHaveCount(0);
  });

  test('a card that a filter hides after the move is named, with a way back', async ({ page }) => {
    await page.getByRole('button', { name: 'Filter by status' }).click();
    await page.getByRole('checkbox', { name: 'New' }).click();
    await page.keyboard.press('Escape');
    const from = column(page, 'New');
    await expect(column(page, 'Solid').getByRole('rowheader')).toHaveText('Solid0');
    await dragCard(page, card(from, 'Valkey'), column(page, 'Solid'));
    await expect(page.getByText(/not shown here any more/)).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(card(from, 'Valkey')).toBeVisible();
  });

  test('the keys go from card to card, open one and follow it into another column', async ({
    page,
  }) => {
    const active = grid(page).locator('[data-card].border-accent');
    await grid(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(active).toHaveCount(1);
    const first = (await active.textContent())!;
    await page.keyboard.press('ArrowDown');
    await expect(active).not.toHaveText(first);
    await page.keyboard.press('End');
    await expect(active).toContainText('Virtual Hosts');
    await page.keyboard.press('ArrowRight');
    await expect(column(page, 'Editing').locator('.border-accent')).toHaveCount(1);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    await expect(column(page, 'Learning').locator('.border-accent')).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('complementary', { name: 'Concept' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Home');
    const title = (await active.locator('[data-column=title]').textContent())!;

    await page.keyboard.press('s');
    await page.getByRole('menuitem', { name: 'Solid' }).click();
    await expect(column(page, 'Solid').locator('.border-accent')).toContainText(title);
    await expect(active).toBeInViewport();
  });

  test('a name is changed on its card, and selecting text in it drags nothing', async ({
    page,
  }) => {
    const from = column(page, 'New');
    await card(from, 'Valkey').click({ button: 'right' });
    await page.keyboard.press('Escape');
    await page.keyboard.press('F2');
    const field = from.getByRole('textbox');
    await expect(field).toBeFocused();
    await expect(from.locator('[data-card]', { has: page.getByRole('textbox') })).toHaveAttribute(
      'draggable',
      'false',
    );
    await field.fill('Bộ nhớ đệm 🔑 một cái tên rất dài để xuống dòng trên thẻ của nó');
    await page.keyboard.press('Enter');
    await expect(card(from, 'Bộ nhớ đệm 🔑')).toHaveAttribute('draggable', 'true');
  });

  test('is a part of the view, and the table is one click away', async ({ page }) => {
    await chooseColumns(page, 'Priority');
    await page.getByRole('button', { name: 'Update view' }).click();
    await expect(page.getByRole('button', { name: 'Update view' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'By topic' }).click();
    await expect(grid(page).getByRole('columnheader').first()).toBeVisible();
    await reload(page);
    await page.getByRole('tab', { name: 'All' }).click();
    await expect(column(page, 'High')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Update view' })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Table', exact: true }).click();
    await expect(grid(page).getByRole('columnheader').first()).toBeVisible();
  });

  test('sorts the cards without the headers of a table', async ({ page }) => {
    const names = () => cards(column(page, 'New')).locator('[data-column=title]').allTextContents();
    const before = await names();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await inView(page).getByRole('button', { name: 'Ascending' }).click();
    await expect.poll(names).toEqual(before.toReversed());
  });

  test('comes back to the same place after going elsewhere', async ({ page }) => {
    const scroller = column(page, 'Learning').getByRole('presentation').first();
    await scroller.hover();
    await page.mouse.wheel(0, 4000);
    const seen = cards(column(page, 'Learning')).filter({ visible: true });
    await expect
      .poll(() => scroller.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(3000);
    const place = await scroller.evaluate((element) => element.scrollTop);
    await sidebar(page).getByRole('link', { name: 'Boards', exact: true }).click();
    await expect(grid(page, 'Boards')).toBeVisible();
    await page.goBack();
    await expect(seen.first()).toBeVisible();
    await expect
      .poll(() => scroller.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(place - 200);
  });
});

test('questions are cards as well, by how well they were recalled', async ({ page }) => {
  await visit(page, '/main/questions');
  await showCards(page);
  await expect(column(page, 'New', 'Questions')).toBeVisible();
  await chooseColumns(page, 'Confidence');
  const columns = grid(page, 'Questions').getByRole('row');
  await expect(columns).toHaveCount(6);
  const from = column(page, 'Weak', 'Questions');
  const to = column(page, 'Partial', 'Questions');
  const before = await countOf(to);
  await dragCard(page, cards(from).first(), to);
  await expect.poll(() => countOf(to)).toBe(before + 1);
});

test('the boards are cards by priority, also in Draft', async ({ page }) => {
  await visit(page, '/main/boards');
  await showCards(page);
  const low = column(page, 'Low', 'Boards');
  const high = column(page, 'High', 'Boards');
  await scrollToEnd(low);
  await dragCard(page, card(low, 'Redis in Practice'), high);
  await expect(card(high, 'Redis in Practice')).toBeVisible();
  await waitUntilSaved(page);

  await visit(page, '/draft/knowledge');
  await page.keyboard.press('c');
  await page.getByRole('combobox', { name: /concept/i }).fill('Only a thought');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await showCards(page);
  await dragCard(page, card(column(page, 'New'), 'Only a thought'), column(page, 'Editing'));
  await reload(page);
  await expect(card(column(page, 'Editing'), 'Only a thought')).toBeVisible();
});
