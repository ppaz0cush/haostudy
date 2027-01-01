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

test('a program corrects one point of an indented list while the user writes in another one, and nothing is there twice', async ({
  page,
  server,
}) => {
  const { id } = await server.request<{ id: string }>('POST', '/concepts', {
    title: 'Khoá phân tán',
    document: { markdown: '- Redis\n  - SET NX\n  - hết hạn\n    - watchdog\n- Zookeeper' },
  });
  await page.goto(`/concepts/${id}`);
  const editor = pageEditor(page);
  await editor.getByText('SET NX').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' với TTL');

  const text = `/documents/${id}`;
  const { parts } = await server.request<{ parts: { id: string; markdown: string }[] }>(
    'GET',
    `${text}?format=parts`,
  );
  const old = parts.find(({ markdown }) => /watchdog/.test(markdown) && !/Redis/.test(markdown))!;
  await server.request('PUT', `${text}/blocks/${old.id}`, { markdown: '- watchdog gia hạn 🔁' });
  await page.keyboard.type(', và');
  await comeBack(page);
  await page.keyboard.type(' Lua');

  const expectOnce = async () => {
    for (const point of [
      'Redis',
      'SET NX với TTL, và Lua',
      'hết hạn',
      'watchdog gia hạn 🔁',
      'Zookeeper',
    ]) {
      await expect(editor.getByText(point, { exact: true })).toHaveCount(1);
    }
    await expect(editor.locator('[data-content-type="bulletListItem"]')).toHaveCount(5);
  };
  await expectOnce();
  await reload(page);
  await expectOnce();
});
