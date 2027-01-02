import type { Locator, Page } from '@playwright/test';
import { pageEditor, panelEditor } from './editors';
import { expect, panel, reload, test, visit, waitUntilSaved } from './fixtures';
import { addStoredBlocks, createElsewhere, saveElsewhere } from './stored';
import type { TestServer } from './server';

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

/** Notes what was marked, because the mark may be gone before a busy computer looks for it. */
const noteMarks = () => {
  const marked = new WeakSet<Element>();
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...how) {
    marked.add(this);
    return animate.apply(this, how);
  };
  Object.assign(window, { marked });
};

const isMarked = (passage: Locator) =>
  passage.evaluate((element) => {
    const { marked } = window as unknown as { marked: WeakSet<Element> };
    // A drawing is marked before it has content.
    return ['.bn-block-content', '.bn-block-outer'].some((part) =>
      marked.has(element.closest(part)!),
    );
  });

async function expectShown(passage: Locator): Promise<void> {
  await expect(passage).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isMarked(passage)).toBe(true);
}

const option = (page: Page, name: string | RegExp) => page.getByRole('option', { name });

async function search(page: Page, query: string): Promise<void> {
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).pressSequentially(query);
}

test.beforeEach(({ context }) => context.addInitScript(noteMarks));

test.describe('Ctrl+K', () => {
  test('finds words inside of a text, and opens the passage', async ({ page, server, context }) => {
    const passage = 'Khóa phân tán giữ một vé trong mười phút.';
    const { id, blockIds } = await writeLongText(server, 'Tickets', passage, 'End.');
    await visit(page, '/trash');
    // In any order, without accents, and only the beginning of a word.
    await search(page, 'TAN ve kho');
    const result = option(page, new RegExp(`^Tickets .*${passage}`));
    await expect(result).toHaveAttribute('aria-selected', 'true');
    await expect(result.locator('mark')).toHaveText(['Khó', 'tán', 'vé']);

    const opened = context.waitForEvent('page');
    await page.keyboard.press('Control+Enter');
    const other = await opened;
    await expect(other).toHaveURL(`/tech/concepts/${id}#${blockIds[0]}`);
    await expectShown(pageEditor(other).getByText(passage));
    await other.close();

    await search(page, 'tan ve kho');
    await expect(result).toBeVisible();
    await page.keyboard.press('Enter');
    await expectShown(panelEditor(page).getByText(passage));
    await expect(page).toHaveURL(`/tech/trash?peek=concept:${id}:${blockIds[0]}`);
  });

  test('says that words are in what he has missed', async ({ page, server }) => {
    await saveElsewhere(server, 'concepts', 'cpt_raft', (concept) => ({
      ...concept,
      missed: 'Forgot the waitingroom.',
    }));
    await visit(page, '/trash');
    await search(page, 'waitingroom');
    await expect(option(page, /^Raft.*Forgot the waitingroom/)).toBeVisible();
  });

  test('finds words in a drawing, and shows the drawing', async ({ page, server }) => {
    const { id } = await writeLongText(server, 'Tickets', 'End.');
    const plainText = 'Client\nReservation service';
    const scene = { elements: [], appState: {} };
    const at = new Date().toISOString();
    await createElsewhere(server, 'drawings', {
      id: 'drw_seats',
      content: JSON.stringify({
        format: 'excalidraw',
        formatVersion: 2,
        scene,
        files: {},
        plainText,
      }),
      preview: null,
      conflicts: '[]',
      plainText,
      createdAt: at,
      updatedAt: at,
    });
    const drawing = { id: 'b_seats', type: 'drawing', props: { drawingId: 'drw_seats' } };
    await addStoredBlocks(server, id, [{ ...drawing, children: [] }]);
    await visit(page, '/trash');
    await search(page, 'reservation');
    await option(page, /^Tickets.*Reservation service/).click();
    await expect(page).toHaveURL(new RegExp(`/concepts/${id}\\?drawing=drw_seats`));
    await expect(page.getByRole('dialog', { name: 'Drawing' })).toContainText('Tickets');
  });

  test('never opens what was found for the words before', async ({ page, server }) => {
    const write = (title: string, markdown: string) =>
      server.request('POST', '/concepts', { title, document: { markdown } });
    await write('Alpha', 'sundial orchard');
    await write('Beta', 'sundial orchardgreen');
    await visit(page, '/trash');
    await search(page, 'sundial orch');
    await expect(page.getByRole('option')).toHaveCount(2);

    await page.route('**/search?*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    const field = page.getByRole('combobox', { name: 'Search' });
    await field.pressSequentially('ardg');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Name')).toHaveText('Beta');

    // When nothing fits, this Enter is forgotten.
    await search(page, 'sundial orch');
    await expect(page.getByRole('option')).toHaveCount(2);
    await field.pressSequentially('x');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Nothing found for “sundial orchx”')).toBeVisible();
    await expect(field).toBeVisible();
  });

  test('shows more when he asks for it, in names and on pages', async ({ page, server }) => {
    for (let index = 10; index < 24; index++) {
      await server.request('POST', '/concepts', {
        title: `Lantern ${index}`,
        document: { markdown: `A moonstone, number ${index}.` },
      });
    }
    await visit(page, '/trash');
    const names = page.getByRole('option', { name: /^Lantern/ });
    const more = page.getByRole('option', { name: /^Show more/ });
    await search(page, 'lantern');
    await expect(names).toHaveCount(12);
    await expect(more).toContainText('12 of 14');
    // With the keys, he goes on where he was.
    for (let step = 0; step < 12; step++) await page.keyboard.press('ArrowDown');
    await expect(more).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(names).toHaveCount(14);
    await expect(more).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    await expect(names.nth(12)).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Control+a');
    await page.getByRole('combobox', { name: 'Search' }).pressSequentially('moonstone');
    await expect(more).toContainText('8 of 14');
    await more.click();
    await expect(names).toHaveCount(14);
    await expect(page.getByRole('combobox', { name: 'Search' })).toBeFocused();
  });

  test('leads to the node of a graph that has the words', async ({ page }) => {
    const chosen = page.locator('.react-flow__node.selected');
    await visit(page, '/trash');
    await search(page, 'somebody brow');
    await option(page, /Somebody with a browser/).click();
    await expect(page.getByRole('application', { name: 'Knowledge graph' })).toBeVisible();
    await expect(chosen).toHaveText(/Somebody with a browser/);
    await expect(chosen).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('combobox', { name: 'Find on this graph' })).toHaveCount(0);

    // Several have them, so he chooses. Nothing of it stays when the graph is closed.
    await page.goto(
      '/tech/concepts/cpt_deployment-concept?drawing=drw_rolling-update&find=version',
    );
    await expect(page.getByRole('combobox', { name: 'Find on this graph' })).toHaveValue('version');
    await expect(page.locator('#found-on-graph').getByRole('option')).toHaveCount(2);
    await expect(chosen).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('combobox', { name: 'Find on this graph' })).toHaveCount(0);
    await expect(chosen).toHaveText(/version/);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL('/tech/concepts/cpt_deployment-concept');
  });

  test('leaves titles where they are when texts arrive', async ({ page }) => {
    let answer = () => {};
    const mayAnswer = new Promise<void>((resolve) => (answer = resolve));
    const isAsked = new Promise<void>((resolve) => {
      // On a busy computer the letters come slowly, and there is more than one request.
      void page.route('**/search?*', async (route) => {
        resolve();
        await mayAnswer;
        await route.continue();
      });
    });
    await visit(page, '/trash');
    await search(page, 'cache');
    await isAsked;
    const options = page.getByRole('option');
    const titles = await options.allInnerTexts();
    await page.keyboard.press('ArrowUp');
    const last = options.nth(titles.length - 1);
    await expect(last).toHaveAttribute('aria-selected', 'true');
    const position = await last.boundingBox();

    answer();
    await expect(page.getByText(/^On pages/)).toBeAttached();
    expect((await options.allInnerTexts()).slice(0, titles.length)).toEqual(titles);
    await expect(last).toHaveAttribute('aria-selected', 'true');
    expect(await last.boundingBox()).toEqual(position);
  });

  test('finds what was written a moment ago', async ({ page, server }) => {
    const { id } = await writeLongText(server, 'Tickets', 'End.');
    await page.goto(`/concepts/${id}`);
    await pageEditor(page).getByText('End.').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Overselling is over.');
    await search(page, 'overselling');
    await expect(option(page, /^Tickets .*End\. Overselling is over\./)).toBeVisible();
    await waitUntilSaved(page);
  });

  test('stays on the page when that is where the words are', async ({ page, server }) => {
    const { id, blockIds } = await writeLongText(server, 'Tickets', 'Waitingroom.', 'End.');
    await page.goto(`/concepts/${id}`);
    const first = pageEditor(page).getByText(filling[0]!);
    // The editor gets the focus back, and its cursor is somewhere else.
    await first.click();
    await search(page, 'waitingroom');
    await option(page, /^Tickets .*Waitingroom\./).click();
    await expectShown(pageEditor(page).getByText('Waitingroom.'));
    await expect(page).toHaveURL(`/tech/concepts/${id}#${blockIds[0]}`);
    await expect(panel(page)).toHaveCount(0);

    await first.scrollIntoViewIfNeeded();
    await search(page, 'waitingroom');
    await option(page, /^Tickets .*Waitingroom\./).click();
    await expect(pageEditor(page).getByText('Waitingroom.')).toBeInViewport();
  });

  test.describe('without a connection', () => {
    test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED/ });

    test('still finds titles, and says that texts cannot be searched', async ({
      page,
      context,
    }) => {
      await visit(page, '/trash');
      await search(page, 'idempotency');
      await expect(page.getByText(/^On pages/)).toBeAttached();
      await context.setOffline(true);
      const input = page.getByRole('combobox', { name: 'Search' });
      await input.pressSequentially(' ke');
      const line = page.getByRole('status').filter({ hasText: 'Texts cannot be searched now' });
      await expect(line).toHaveText('Texts cannot be searched now. The server is not reachable.');
      await expect(option(page, /^Idempotency key/)).toBeVisible();

      await context.setOffline(false);
      await input.pressSequentially('y');
      await expect(line).toHaveCount(0);
      await expect(page.getByText(/^On pages/)).toBeAttached();
    });
  });
});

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
    const marks = () =>
      onPage.evaluate((element) => element.closest('.bn-block-content')!.getAnimations().length);
    await expect.poll(marks).toBe(0);

    // The panel remembers what it showed last, and the passage is in the document.
    await page.goto('/folders/fol_everything?peek=concept:cpt_cache');
    await page.goto(`/folders/fol_everything?peek=concept:${id}:${blockIds[0]}`);
    const inPanel = panelEditor(page).getByText('One seat, two buyers.');
    await expectShown(inPanel);
    await panel(page).getByRole('button', { name: 'Open as full page' }).click();
    await expect(page).toHaveURL(`/tech/concepts/${id}#${blockIds[0]}`);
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
      `/tech/concepts/${from.id}?peek=concept:${id}:${blockIds[0]}#${from.blockIds[0]}`,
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
});
