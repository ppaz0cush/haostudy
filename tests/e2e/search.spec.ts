import type { Locator, Page } from '@playwright/test';
import { pageEditor, panelEditor } from './editors';
import { expect, reload, test } from './fixtures';
import { addStoredBlocks } from './stored';
import type { TestServer } from './server';

const panel = (page: Page, name: 'Concept' | 'Question') =>
  page.getByRole('complementary', { name });

/** So long that no passage is visible at first. */
const filling = Array.from({ length: 30 }, (_, index) => `Paragraph ${index + 1} about something.`);

/** Creates a concept with a long text. Returns the ids of its blocks in the order of the paragraphs. */
async function writeLongText(
  server: TestServer,
  title: string,
  ...paragraphs: string[]
): Promise<{ id: string; blockIds: string[] }> {
  const markdown = [...filling, ...paragraphs].join('\n\n');
  const { id } = await server.request<{ id: string }>('POST', '/concepts', {
    title,
    document: { markdown },
  });
  return { id, blockIds: (await blocksOf(server, id)).slice(filling.length) };
}

async function blocksOf(server: TestServer, ownerId: string): Promise<string[]> {
  const path = `/documents/${ownerId}?format=parts`;
  const { parts } = await server.request<{ parts: { id: string }[] }>('GET', path);
  return parts.map((part) => part.id);
}

/** Marked for a moment, which is not visible in the attributes of the elements. */
const isMarked = (passage: Locator) =>
  passage.evaluate((element) => element.closest('.bn-block-content')!.getAnimations().length > 0);

async function expectShown(passage: Locator): Promise<void> {
  await expect(passage).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isMarked(passage)).toBe(true);
}

test.describe('the address of a passage', () => {
  test('leads to it, on the page and in the side panel', async ({ page, server }) => {
    const { id, blockIds } = await writeLongText(
      server,
      'Tickets',
      'One seat, two buyers.',
      'End.',
    );
    await page.goto(`/concepts/${id}#${blockIds[0]}`);
    const onPage = pageEditor(page).getByText('One seat, two buyers.');
    await expectShown(onPage);
    await expect.poll(() => isMarked(onPage)).toBe(false);

    // The panel remembers what it showed last, and the passage is in the document.
    await page.goto('/knowledge?peek=concept:cpt_redis');
    await panel(page, 'Concept')
      .getByRole('tab', { name: /Connections/ })
      .click();
    await page.goto(`/knowledge?peek=concept:${id}:${blockIds[0]}`);
    const inPanel = panelEditor(page).getByText('One seat, two buyers.');
    await expectShown(inPanel);
    await panel(page, 'Concept').getByRole('button', { name: 'Open as full page' }).click();
    await expect(page).toHaveURL(`/concepts/${id}#${blockIds[0]}`);
    await expectShown(onPage);

    await reload(page);
    await expectShown(onPage);
  });

  test('can be written into a text as a link', async ({ page, server }) => {
    const { id, blockIds } = await writeLongText(
      server,
      'Tickets',
      'One seat, two buyers.',
      'End.',
    );
    const from = await writeLongText(
      server,
      'Shop',
      `See [seats](/concepts/${id}#${blockIds[0]}).`,
    );
    await page.goto(`/concepts/${from.id}#${from.blockIds[0]}`);
    const link = pageEditor(page).getByRole('link', { name: 'seats' });
    const passage = panelEditor(page).getByText('One seat, two buyers.');
    await link.click();
    await expectShown(passage);
    await expect(page).toHaveURL(
      `/concepts/${from.id}?peek=concept:${id}:${blockIds[0]}#${from.blockIds[0]}`,
    );

    // The same one again, after reading on somewhere else.
    await panelEditor(page).getByText('Paragraph 1 about').scrollIntoViewIfNeeded();
    await expect(passage).not.toBeInViewport();
    await link.click();
    await expectShown(passage);
  });

  test('opens the toggles around it', async ({ page, server }) => {
    const { id } = await writeLongText(server, 'Tickets', 'End.');
    const line = (key: string, text: string, children: unknown[] = []) => ({
      id: key,
      type: 'toggleListItem',
      props: {},
      content: [{ type: 'text', text, styles: {} }],
      children,
    });
    const inner = line('b_inner', 'Hold a seat', [line('b_deep', 'For ten minutes')]);
    await addStoredBlocks(server, id, [line('b_outer', 'Deep dives', [inner])]);
    await page.goto(`/concepts/${id}`);
    await expect(pageEditor(page).getByText('Hold a seat')).toBeHidden();
    await page.goto(`/concepts/${id}#b_deep`);
    await expectShown(pageEditor(page).getByText('For ten minutes'));
  });

  test('opens the text from its beginning when the passage is gone', async ({ page, server }) => {
    const { id } = await writeLongText(server, 'Tickets', 'End.');
    await page.goto(`/concepts/${id}#b_deleted`);
    await expect(pageEditor(page).getByText('Paragraph 1 about')).toBeInViewport();
    await expect(pageEditor(page).getByText('End.')).not.toBeInViewport();
  });

  test('does not reveal an answer, and leads to the passage once it is revealed', async ({
    page,
    server,
  }) => {
    const markdown = [...filling, 'Hold every seat for ten minutes.', 'End.'].join('\n\n');
    const { id } = await server.request<{ id: string }>('POST', '/questions', {
      title: 'Design a shop for tickets',
      answer: { markdown },
    });
    const blockId = (await blocksOf(server, id)).at(-2);
    await page.goto(`/questions/${id}#${blockId}`);
    const passage = pageEditor(page).getByText('Hold every seat for ten minutes.');
    await expect(page.getByRole('button', { name: /Reveal answer/ })).toBeVisible();
    await expect(passage).toHaveCount(0);
    await page.keyboard.press('Space');
    await expectShown(passage);
  });
});
