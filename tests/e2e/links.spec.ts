import type { Page } from '@playwright/test';
import { addParagraph, pageEditor, panelEditor } from './editors';
import { expect, test, waitUntilSaved } from './fixtures';
import { readStored } from './stored';

const list = (page: Page) => page.getByRole('listbox', { name: 'Link to' });
const option = (page: Page, name: string | RegExp) => list(page).getByRole('option', { name });
const chosen = (page: Page) => list(page).getByRole('option', { selected: true });
const panel = (page: Page, type: 'Concept' | 'Question' = 'Concept') =>
  page.getByRole('complementary', { name: type });
const title = (page: Page) => panel(page).getByRole('textbox', { name: 'Title' });
const mentions = (page: Page) => page.getByRole('region', { name: 'Mentioned in' });

/** The answer about a rate limiter, open for writing at its end. */
async function openAnswer(page: Page): Promise<void> {
  await page.goto('/questions/qst_redis-75');
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await pageEditor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
}

/** Opens a concept that has no text yet and puts the cursor into its editor. */
async function openEmptyText(page: Page): Promise<void> {
  await page.goto('/concepts/cpt_redis-functions');
  await pageEditor(page).click();
}

/** Writes a link to Redis Cluster into the text about rate limiting. */
async function mentionCluster(page: Page): Promise<void> {
  await page.goto('/concepts/cpt_rate-limiting');
  await addParagraph(page, pageEditor(page), 'Counters live in @redis clus');
  await expect(chosen(page)).toContainText('Redis Cluster');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);
}

test.describe('“@” in a text', () => {
  test('links a concept, writing goes on, and the concept shows where it is mentioned', async ({
    page,
    server,
  }) => {
    await openAnswer(page);
    await page.keyboard.type('Shards come from @clus');
    await expect(option(page, /^Question .*Redis Cluster/)).toBeVisible();
    await expect(chosen(page)).toHaveText(/^Redis Cluster/);
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    await page.keyboard.type(', and each has its own counters.');

    const line = pageEditor(page).getByText('Shards come from');
    await expect(line).toHaveText('Shards come from Redis Cluster, and each has its own counters.');
    const link = line.getByRole('link');
    await expect(link).toHaveText('Redis Cluster');
    await expect(link).toHaveAttribute('href', '/concepts/cpt_redis-cluster');

    await waitUntilSaved(page);
    const { answerDocumentId } = await readStored(server, 'questions', 'qst_redis-75');
    const { blocks } = await readStored(server, 'documents', String(answerDocumentId));
    expect(JSON.parse(String(blocks)).at(-1).content).toEqual([
      { type: 'text', text: 'Shards come from ', styles: {} },
      {
        type: 'link',
        href: '/concepts/cpt_redis-cluster',
        content: [{ type: 'text', text: 'Redis Cluster', styles: {} }],
      },
      { type: 'text', text: ', and each has its own counters.', styles: {} },
    ]);

    await link.click();
    await expect(title(page)).toHaveValue('Redis Cluster');
    await panel(page).getByRole('tab', { name: 'Mentioned in 1' }).click();
    await expect(panel(page).getByRole('listitem')).toHaveText([/^Design a rate limiter/]);
    // A question is named and not quoted, because what it says is the answer.
    await expect(panel(page)).not.toContainText('Shards come from');
  });

  test('offers what was changed last at first, and never the text itself', async ({ page }) => {
    await openEmptyText(page);
    await page.keyboard.type('@');
    await expect(list(page).getByRole('option')).toHaveCount(8);
    await page.keyboard.type('Redis Functions');
    await expect(list(page).getByRole('option', { name: /^Concept/ })).toHaveCount(0);
  });

  test('creates a concept that does not exist yet, with the topics of the text', async ({
    page,
    server,
  }) => {
    await openEmptyText(page);
    await page.keyboard.type('Compare with @Flash sale');
    await page.keyboard.press('ArrowDown');
    await expect(chosen(page)).toHaveText('Create “Flash sale”');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' and others');
    const link = pageEditor(page).getByRole('link', { name: 'Flash sale' });
    await link.click();
    await expect(title(page)).toHaveValue('Flash sale');
    await expect(panel(page).getByRole('tab', { name: 'Mentioned in 1' })).toBeVisible();
    // The cursor is still in the other text.
    await expect(pageEditor(page)).toHaveText(/^Compare with Flash sale and others/);

    await waitUntilSaved(page);
    const id = (await link.getAttribute('href'))!.split('/').at(-1)!;
    const { topicIds } = await readStored(server, 'concepts', id);
    expect(topicIds).toEqual(['top_redis']);

    // From now on it exists, whatever case somebody writes it in.
    await pageEditor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' @flash SALE');
    await expect(list(page).getByRole('option')).toHaveText([/^Flash sale/]);
  });

  test('leaves the text alone after Escape, a space, in an e-mail address, in code and in a sentence', async ({
    page,
  }) => {
    await openEmptyText(page);
    const editor = pageEditor(page);
    await page.keyboard.type('@redis');
    await expect(list(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await page.keyboard.type(' stays');
    await page.keyboard.press('Enter');

    await page.keyboard.type('ask hao@redis');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press('Enter');

    await page.keyboard.type('10,000 requests @ redis');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press('Enter');

    await page.keyboard.type('`x@` @Cacheable keeps the result, so nobody asks again');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press('Enter');
    await page.keyboard.type('the end');

    await expect(editor.locator('.bn-block-content')).toHaveText([
      '@redis stays',
      'ask hao@redis',
      '10,000 requests @ redis',
      'x@ @Cacheable keeps the result, so nobody asks again',
      'the end',
    ]);
    await expect(editor.getByRole('link')).toHaveCount(0);
  });

  test('does not create anything when Enter ends a line that has an “@” in it', async ({
    page,
  }) => {
    await openEmptyText(page);
    const lines = ['as @levelsio says', 'npm i @tiptap/core', '@Override'];
    for (const line of lines) {
      await page.keyboard.type(line);
      await expect(option(page, /^Create/)).toBeVisible();
      await expect(chosen(page)).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(list(page)).toBeHidden();
    }
    // The first letter after a backtick will be code, but is not yet.
    await page.keyboard.type('`@redis');
    await expect(list(page)).toBeHidden();
    await page.keyboard.type('`');
    await page.keyboard.press('Enter');
    await expect(pageEditor(page).locator('.bn-block-content')).toHaveText([
      ...lines,
      '@redis',
      '',
    ]);
    await expect(pageEditor(page).getByRole('link')).toHaveCount(0);
  });

  test('finds names with a slash, and keeps the look of the words around it', async ({ page }) => {
    await openEmptyText(page);
    await page.keyboard.press('Control+b');
    await page.keyboard.type('see @TCP/IP');
    await expect(option(page, /TCP\/IP/)).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' first');
    await expect(pageEditor(page).locator('strong')).toHaveText(['see TCP/IP first']);
    await page.keyboard.press('Enter');
    await page.keyboard.type('/quo');
    await expect(page.getByRole('listbox').getByRole('option', { name: /Quote/ })).toBeVisible();
  });

  test('is undone in one step, and works in the side panel', async ({ page }) => {
    await page.goto('/knowledge?peek=concept:cpt_redis-functions');
    await panelEditor(page).click();
    await page.keyboard.type('see @redis clus');
    await expect(chosen(page)).toContainText('Redis Cluster');
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await expect(title(page)).toHaveValue('Redis Functions');

    await page.keyboard.type(' @redis clus');
    await expect(chosen(page)).toContainText('Redis Cluster');
    await option(page, /^Concept Redis Cluster/).click();
    await expect(panelEditor(page)).toHaveText(/^see @redis clus Redis Cluster/);
    await page.keyboard.press('Control+z');
    await expect(panelEditor(page)).toHaveText(/^see @redis clus @redis clus/);
  });
});

test.describe('a link between texts', () => {
  test('opens the side panel in fundamentals and in practice', async ({ page }) => {
    await page.goto('/concepts/cpt_redis-streams');
    await pageEditor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('More in @redis clus');
    await expect(chosen(page)).toContainText('Redis Cluster');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);
    await page.goto('/topics/top_redis/fundamentals');
    const streams = page.getByRole('article').getByRole('region', { name: 'Redis Streams' });
    await streams.getByText('More in').getByRole('link', { name: 'Redis Cluster' }).click();
    await expect(title(page)).toHaveValue('Redis Cluster');

    await openAnswer(page);
    await page.keyboard.type('Shards come from @redis clus');
    await expect(chosen(page)).toContainText('Redis Cluster');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('allows 100 requests per minute');
    await page.getByRole('button', { name: 'Practice these' }).click();
    await page.getByRole('button', { name: 'Reveal answer' }).click();
    const answer = page.getByRole('region', { name: 'Answer' });
    await answer.getByRole('link', { name: 'Redis Cluster' }).click();
    await expect(title(page)).toHaveValue('Redis Cluster');
    await expect(answer).toBeVisible();
  });

  test('leads from a concept to the place that mentions it, and does not reveal an answer', async ({
    page,
  }) => {
    await openAnswer(page);
    await page.keyboard.type('Shards come from @redis clus');
    await expect(chosen(page)).toContainText('Redis Cluster');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);

    await page.goto('/concepts/cpt_redis-cluster');
    await mentions(page).getByRole('link').click();
    const question = panel(page, 'Question');
    await expect(question.getByText('Answer it yourself first')).toBeVisible();
    await expect(question).not.toContainText('Shards come from');
    await question.getByRole('button', { name: 'Reveal answer' }).click();
    await expect(question.getByText('Shards come from')).toBeInViewport({ ratio: 1 });
  });

  test('keeps its words when the concept is renamed, and leads to the trash while it is deleted', async ({
    page,
  }) => {
    await mentionCluster(page);
    await page.goto('/concepts/cpt_redis-cluster');
    await expect(mentions(page).getByRole('listitem')).toHaveText(['Rate Limiting']);
    await page.getByRole('main').getByRole('textbox', { name: 'Title' }).fill('Cluster mode');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Concept actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete everywhere' }).click();
    await waitUntilSaved(page);

    await page.goto('/concepts/cpt_rate-limiting');
    const link = pageEditor(page).getByRole('link', { name: 'Redis Cluster' });
    await link.click();
    const beside = page.getByRole('complementary').filter({ hasText: 'no longer exists' });
    await beside.getByRole('button', { name: 'Look in the trash' }).click();
    await page
      .getByRole('listitem', { name: '“Cluster mode”' })
      .getByRole('button', { name: 'Restore' })
      .click();
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await waitUntilSaved(page);
    await page.goto('/concepts/cpt_rate-limiting');
    await link.click();
    await expect(title(page)).toHaveValue('Cluster mode');
  });

  test('is listed in a side panel of any width', async ({ page }) => {
    await mentionCluster(page);
    await page.goto('/knowledge?peek=concept:cpt_redis-cluster');
    const tab = page.getByRole('tab', { name: 'Mentioned in 1' });
    await expect(tab).toBeVisible();
    const edge = (await page.getByRole('separator').last().boundingBox())!;
    await page.mouse.move(edge.x + 2, 400);
    await page.mouse.down();
    await page.mouse.move(edge.x + 600, 400, { steps: 5 });
    await page.mouse.up();
    await tab.click();
    // The panel would scroll sideways to a tab that does not fit, and cut off what stands above it.
    await expect(title(page)).toBeInViewport({ ratio: 1 });
    await expect(tab).toBeInViewport({ ratio: 1 });
  });

  test('is not mentioned any more when it is removed, and nothing is shown then', async ({
    page,
  }) => {
    await mentionCluster(page);
    await page.goto('/concepts/cpt_redis-cluster');
    await expect(mentions(page).getByRole('listitem')).toHaveText(['Rate Limiting']);
    await mentions(page).getByRole('link').click();
    await panelEditor(page).getByText('Counters live in').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Control+Backspace');
    await page.keyboard.press('Control+Backspace');
    await expect(mentions(page)).toBeHidden();
    await expect(page.getByRole('region', { name: 'Boards' })).toBeVisible();
  });
});
