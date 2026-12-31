import type { Page } from '@playwright/test';
import { expect, node, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';
import type { Elsewhere } from './server';
import { createElsewhere, DATES, drawBoard, newBoard, newConcept, newPlace } from './stored';

/** Boards that are deleted together with the concepts that are only on them. */
const LONG = `Sorting ${'networks and their depth '.repeat(12)}`.trim();
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const list = (page: Page, name: 'Concepts that go' | 'Concepts that stay') =>
  page.getByRole('list', { name }).getByRole('listitem');
const row = (page: Page, name: string) => page.getByRole('row', { name });
const link = (page: Page, name: 'Knowledge' | 'Boards' | 'Trash') =>
  sidebar(page).getByRole('link', { name, exact: true });
const choose = (page: Page) =>
  page.getByRole('menuitem', { name: 'Delete board and its concepts…' }).click();

// The browser reports what it cannot load without a connection, and an event listener inside of Excalidraw.
test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED|unload is not allowed/ });

/** A graph of four new concepts and Redis, which the demo content uses everywhere. The text of Kafka leads to one of them. */
async function addSorting(server: Elsewhere): Promise<void> {
  const concepts = [
    newConcept('heapsort', 'Đống nhị phân 🗻'),
    newConcept('mergesort', 'Merge sort'),
    newConcept('quicksort', 'Quicksort'),
    { ...newConcept('networks', LONG), archivedAt: DATES.createdAt },
  ];
  await createElsewhere(server, 'concepts', ...concepts);
  await createElsewhere(server, 'boards', newBoard('sorting', 'Sắp xếp'));
  const keys = ['heapsort', 'mergesort', 'quicksort', 'networks', 'redis'];
  const places = keys.map((key, index) => newPlace('sorting', key, index * 240));
  await createElsewhere(server, 'boardNodes', ...places);
  await createElsewhere(server, 'relationships', {
    ...DATES,
    id: 'rel_sorting',
    sourceId: 'cpt_heapsort',
    targetId: 'cpt_mergesort',
    typeId: 'rlt_uses',
    directed: true,
    label: '',
  });
  const markdown = 'It is sorted with [Quicksort](/concepts/cpt_quicksort).';
  await server.request('POST', '/documents/cpt_kafka/blocks', { markdown });
}

test('a board goes together with the concepts that are only on it, and all comes back from the trash', async ({
  page,
  server,
}) => {
  await addSorting(server);
  await visit(page, '/boards/brd_sorting');
  await expect(node(page, 'heapsort')).toBeVisible();
  const actions = page.getByRole('button', { name: 'Board actions' });
  await actions.click();
  await choose(page);
  const asked = dialog(page, 'Delete board “Sắp xếp”');
  await expect(list(page, 'Concepts that go')).toHaveText([
    'Đống nhị phân 🗻',
    'Merge sort',
    `${LONG} (archived)`,
  ]);
  await expect(list(page, 'Concepts that stay')).toHaveText([
    /^Quicksort linked in the text of “.*Kafka.*”$/,
    /^Redis on board “.+”, .+ and \d+ more$/,
  ]);
  await page.keyboard.press('Escape');
  await expect(asked).toHaveCount(0);
  await expect(node(page, 'heapsort')).toBeVisible();

  // Everything works with the keyboard.
  await actions.press('Enter');
  await page.getByRole('menuitem', { name: 'Delete board and its concepts…' }).press('Enter');
  await expect(asked.getByRole('button', { name: 'Delete board and 3 concepts' })).toBeEnabled();
  await asked.getByRole('checkbox', { name: 'All concepts' }).press('Space');
  await expect(asked.getByRole('button', { name: 'Delete board', exact: true })).toBeVisible();
  await asked.getByRole('checkbox', { name: 'All concepts' }).press('Space');
  await asked.getByRole('checkbox', { name: 'Merge sort' }).press('Space');
  await expect(asked).toContainText('1 connection with what stays goes, too.');
  await asked.getByRole('button', { name: 'Delete board and 2 concepts' }).press('Enter');

  await expect(page).toHaveURL(/\/boards$/);
  await expect(dialog(page, 'Deleted board “Sắp xếp”')).toContainText(
    'It is in the trash, together with 2 concepts.',
  );
  await reload(page);
  await expect(row(page, 'Java Core')).toBeVisible();
  await expect(row(page, 'Sắp xếp')).toHaveCount(0);
  await page.goto('/concepts/cpt_heapsort');
  await expect(page.getByText('This concept no longer exists')).toBeVisible();
  await page.goto('/concepts/cpt_mergesort');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Merge sort');

  await link(page, 'Trash').click();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await waitUntilSaved(page);
  await page.goto('/boards/brd_sorting');
  for (const key of ['heapsort', 'mergesort', 'quicksort', 'networks', 'redis']) {
    await expect(node(page, key)).toBeVisible();
  }
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
});

test('nothing goes without a connection, and what is used in the meantime stays', async ({
  page,
  context,
  server,
}) => {
  await addSorting(server);
  await visit(page, '/boards');
  await row(page, 'Sắp xếp').click({ button: 'right' });
  await choose(page);
  const asked = dialog(page, 'Delete board “Sắp xếp”');
  const agree = asked.getByRole('button', { name: 'Delete board and 3 concepts' });
  await expect(agree).toBeEnabled();
  await context.setOffline(true);
  await agree.click();
  await expect(asked.getByRole('alert')).toContainText('Nothing was deleted.');
  await context.setOffline(false);

  const question = { title: 'What is a heap?', conceptIds: ['cpt_heapsort'] };
  await server.request('POST', '/questions', question);
  await agree.click();
  await expect(dialog(page, 'Deleted board “Sắp xếp”')).toContainText(
    'It is in the trash, together with 2 concepts. 1 concept stays after all, because of what has changed meanwhile.',
  );
  await expect(row(page, 'Sắp xếp')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(row(page, 'Sắp xếp')).toContainText('5');
  await reload(page);
  await row(page, 'Sắp xếp').getByRole('link').click();
  await expect(node(page, 'mergesort')).toBeVisible();
  await expect(node(page, 'networks')).toBeVisible();
});

test('several boards take what is only on them, also in Draft and with a drawing', async ({
  page,
  server: { inDraft },
}) => {
  const concepts = [newConcept('bond', 'Trái phiếu'), newConcept('stock', 'Cổ phiếu')];
  await createElsewhere(inDraft, 'concepts', ...concepts);
  await createElsewhere(
    inDraft,
    'boards',
    newBoard('money', 'Tiết kiệm'),
    newBoard('other', 'Khác'),
  );
  await createElsewhere(inDraft, 'boardNodes', newPlace('money', 'bond', 0));
  await drawBoard(inDraft, { id: 'brd_flow', name: 'Dòng tiền' }, [
    { id: 'one', words: 'Nợ', link: '/concepts/cpt_bond' },
    { id: 'two', words: 'Vốn', link: '/concepts/cpt_stock' },
  ]);

  await visit(page, '/draft/boards');
  await row(page, 'Dòng tiền').click({ button: 'right' });
  await choose(page);
  await expect(list(page, 'Concepts that go')).toHaveText(['Cổ phiếu']);
  await expect(list(page, 'Concepts that stay')).toHaveText(['Trái phiếu on board “Tiết kiệm”']);
  await page.getByRole('button', { name: 'Cancel' }).click();

  for (const name of ['Dòng tiền', 'Tiết kiệm']) {
    await row(page, name).getByRole('checkbox').click();
  }
  await page.getByRole('button', { name: 'Delete with concepts…' }).click();
  await page.getByRole('button', { name: 'Delete 2 boards and 2 concepts' }).click();
  const message = dialog(page, 'Deleted 2 boards');
  await expect(message).toContainText('They are in the trash, together with 2 concepts.');
  await expect(row(page, 'Khác')).toBeVisible();
  await expect(row(page, 'Dòng tiền')).toHaveCount(0);
  await link(page, 'Knowledge').click();
  await expect(page.getByText('No concepts yet')).toBeVisible();
  await message.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Cổ phiếu')).toBeVisible();
  await reload(page);
  await expect(row(page, 'Trái phiếu')).toBeVisible();
  await link(page, 'Boards').click();
  await expect(page.getByRole('grid', { name: 'Boards' }).getByRole('link')).toHaveText([
    'Dòng tiền',
    'Tiết kiệm',
    'Khác',
  ]);
});
