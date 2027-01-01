import { comeBack } from './ai';
import { addParagraph, pageEditor } from './editors';
import { expect, reload, test } from './fixtures';
import { createElsewhere } from './stored';

test('what a program writes appears in the open app, with the line that he has drawn elsewhere', async ({
  page,
  server,
}) => {
  await page.goto('/folders/fol_everything');
  const { id, createdAt } = await server.request<{ id: string; createdAt: string }>(
    'POST',
    '/concepts',
    {
      title: 'Written by a program',
      document: { markdown: '## In short\n\nA text with **bold** words.' },
    },
  );
  await createElsewhere(server, 'relationships', {
    id: 'rel_new',
    sourceId: id,
    typeId: 'rlt_uses',
    targetId: 'cpt_cache',
    directed: true,
    label: '',
    note: '',
    createdAt,
    updatedAt: createdAt,
  });
  await comeBack(page);
  await page.getByLabel('Filter by name').fill('written by');
  const row = page.getByRole('row', { name: /Written by a program/ });
  await expect(row).toBeVisible();

  await page.goto(`/concepts/${id}`);
  await expect(pageEditor(page).getByRole('heading', { name: 'In short' })).toBeVisible();
  await expect(pageEditor(page).locator('strong')).toHaveText('bold');
  const lines = page.getByRole('region', { name: 'Lines' });
  await expect(lines.getByRole('link', { name: 'Cache', exact: true })).toBeVisible();

  await server.request('DELETE', `/concepts/${id}`);
  await page.goto('/concepts/cpt_cache');
  await expect(lines).toBeVisible();
  await expect(lines.getByRole('link', { name: 'Written by a program' })).toHaveCount(0);
});

test('a program corrects a paragraph while the user writes in the same document', async ({
  page,
  server,
}) => {
  await page.goto('/concepts/cpt_rate-limiter');
  await expect(pageEditor(page)).toContainText('Allows each user');
  await addParagraph(page, pageEditor(page), 'The user has just written this');

  const text = '/documents/cpt_rate-limiter';
  const { parts } = await server.request<{ parts: { id: string; markdown: string }[] }>(
    'GET',
    `${text}?format=parts`,
  );
  const old = parts.find(({ markdown }) => markdown.startsWith('Allows each user'))!;
  await server.request('PUT', `${text}/blocks/${old.id}`, { markdown: 'Corrected by a program.' });
  await page.keyboard.type(', and goes on writing.');
  await comeBack(page);

  const expectBoth = async () => {
    await expect(pageEditor(page)).toContainText('Corrected by a program.');
    await expect(pageEditor(page)).toContainText(
      'The user has just written this, and goes on writing.',
    );
    await expect(pageEditor(page)).not.toContainText('Allows each user');
  };
  await expectBoth();
  await reload(page);
  await expectBoth();
});
