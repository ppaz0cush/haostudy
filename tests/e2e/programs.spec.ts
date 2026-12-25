import type { Page } from '@playwright/test';
import { addParagraph, pageEditor } from './editors';
import { expect, openBoard, reload, test } from './fixtures';

/** The app asks for changes when the user comes back to it. Otherwise a test would wait for half a minute. */
const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

test('what a program adds appears in the open app', async ({ page, server }) => {
  await openBoard(page, 'redis-overview');
  const concept = await server.request<{ id: string }>('POST', '/concepts', {
    title: 'Written by a program',
    document: { markdown: '## In short\n\nA text with **bold** words.' },
  });
  await server.request('POST', '/connections', {
    sourceId: concept.id,
    kindId: 'rlt_uses',
    targetId: 'cpt_redis',
  });
  await server.request('POST', '/boards/brd_redis-overview/nodes', {
    nodes: [{ conceptId: concept.id }],
  });
  await comeBack(page);
  await expect(page.getByTestId(`node-${concept.id}`)).toContainText('Written by a program');

  await page.goto(`/concepts/${concept.id}`);
  await expect(pageEditor(page).getByRole('heading', { name: 'In short' })).toBeVisible();
  await expect(pageEditor(page).locator('strong')).toHaveText('bold');
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Redis', exact: true }),
  ).toBeVisible();

  await server.request('DELETE', `/concepts/${concept.id}`);
  await openBoard(page, 'redis-overview');
  await expect(page.getByTestId(`node-${concept.id}`)).toHaveCount(0);
});

test('a program corrects a paragraph while the user writes in the same document', async ({
  page,
  server,
}) => {
  await page.goto('/concepts/cpt_rate-limiting');
  await expect(pageEditor(page)).toContainText('A limit is a policy');
  await addParagraph(page, pageEditor(page), 'The user has just written this');

  const text = '/documents/cpt_rate-limiting';
  const { parts } = await server.request<{ parts: { id: string; markdown: string }[] }>(
    'GET',
    `${text}?format=parts`,
  );
  const old = parts.find(({ markdown }) => markdown.startsWith('A limit is a policy'))!;
  await server.request('PUT', `${text}/blocks/${old.id}`, { markdown: 'Corrected by a program.' });
  await page.keyboard.type(', and goes on writing.');
  await comeBack(page);

  const expectBoth = async () => {
    await expect(pageEditor(page)).toContainText('Corrected by a program.');
    await expect(pageEditor(page)).toContainText(
      'The user has just written this, and goes on writing.',
    );
    await expect(pageEditor(page)).not.toContainText('A limit is a policy');
  };
  await expectBoth();
  await reload(page);
  await expectBoth();
});
