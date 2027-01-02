import type { Browser, Page } from '@playwright/test';
import { MINDMAP_FORMAT, type DocBlock } from '@/domain';
import { connectAi, press } from './ai';
import { pageEditor } from './editors';
import { expect, panel, test, visit, waitUntilSaved } from './fixtures';
import type { TestServer } from './server';
import { conceptWith, createElsewhere, DATES, drawingWith } from './stored';

/** Pages of concepts that everybody can read who has the link. */
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const message = (page: Page, name: RegExp | string) => page.getByRole('dialog', { name });
const sharedButton = (page: Page) => page.getByRole('button', { name: 'Shared', exact: true });
const choose = (page: Page, name: string) =>
  page.getByRole('menuitem', { name, exact: true }).click();
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function share(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await choose(page, 'Share');
  await expect(message(page, /^Link to .* copied$/)).toContainText(
    'also what you write there later',
  );
  return copied(page);
}

/** Somebody who has got the link, and has never signed in here. Everything that goes wrong in his browser fails the test. */
async function openStranger(browser: Browser, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (one) => one.type() === 'error' && problems.push(one.text()));
  page.on('request', (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith('http') && hostname !== 'render.localhost')
      problems.push(request.url());
  });
  return { page, context, problems };
}

test('he shares a page, others read what it says at that moment, and nobody does once he has stopped it', async ({
  page,
  browser,
}) => {
  await visit(page, '/tech/concepts/cpt_raft');
  await expect(sharedButton(page)).toHaveCount(0);
  const link = await share(page);
  expect(new URL(link).pathname).toBe('/cpt_raft');
  await expect(sharedButton(page)).toBeVisible();

  const { page: reader, context, problems } = await openStranger(browser);
  await reader.goto(link);
  await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Raft');
  await expect(reader).toHaveTitle('Raft');
  expect(await context.cookies()).toEqual([]);

  await pageEditor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' Viết sau khi chia sẻ 🎯');
  await waitUntilSaved(page);
  await reader.reload();
  await expect(reader.getByText('Viết sau khi chia sẻ 🎯')).toBeVisible();
  expect(problems).toEqual([]);

  // The same wherever the concept is shown, and after a reload.
  await page.goto('/tech/concepts/cpt_pod?peek=concept:cpt_raft');
  await expect(sharedButton(page)).toHaveCount(1);
  await panel(page).getByRole('button', { name: 'Shared', exact: true }).click();
  await choose(page, 'Copy link');
  await expect(message(page, 'Link copied')).toBeVisible();
  expect(await copied(page)).toBe(link);
  await sharedButton(page).click();
  await choose(page, 'Stop sharing');
  await expect(message(page, '“Raft” is private again')).toBeVisible();
  await expect(sharedButton(page)).toHaveCount(0);
  expect((await reader.reload())!.status()).toBe(404);
  await expect(reader.locator('body')).toHaveText('There is no page at this address.');
  await message(page, '“Raft” is private again')
    .getByRole('button', { name: 'Share again' })
    .click();
  await expect(sharedButton(page)).toBeVisible();
  expect((await reader.goto(link))!.status()).toBe(200);
  await context.close();
});

test('Render lists what he has shared, and ends it there', async ({ page, browser }) => {
  await visit(page, '/tech/concepts/cpt_raft');
  const shared = await share(page);
  const { page: reader, context } = await openStranger(browser);

  await page.goto('/render');
  const row = page.getByRole('row', { name: /Raft/ });
  await expect(row).toContainText('Concept Tech');
  await expect(row).toContainText('Public');
  const opening = page.waitForEvent('popup');
  await row.click();
  const opened = await opening;
  await expect(opened.getByRole('heading', { level: 1 })).toHaveText('Raft');
  expect(opened.url()).toBe(shared);
  await opened.close();

  await row.getByRole('checkbox').click();
  await expect(page.getByRole('button', { name: 'Make private' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete…' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await row.click({ button: 'right' });
  await choose(page, 'Stop sharing');
  await expect(row).toHaveCount(0);
  await expect(message(page, '“Raft” is private now')).toContainText('It is still in Tech');
  expect((await reader.goto(shared))!.status()).toBe(404);

  const back = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open it' }).click();
  const concept = await back;
  await expect(concept.getByLabel('Name')).toHaveText('Raft');
  await expect(sharedButton(concept)).toHaveCount(0);
  await context.close();
});

test('a shared concept that is deleted is private, also when it comes back', async ({
  page,
  browser,
}) => {
  await visit(page, '/tech/concepts/cpt_raft');
  const link = await share(page);
  const { page: reader, context } = await openStranger(browser);
  const statusNow = async () => (await reader.goto(link))!.status();
  expect(await statusNow()).toBe(200);

  const remove = async () => {
    await page.getByRole('button', { name: 'Concept actions' }).click();
    await choose(page, 'Delete');
  };
  // Faster than it can be saved, so the server never hears that it was gone.
  await remove();
  const deleted = message(page, 'Deleted “Raft”');
  await expect(deleted).toContainText('nobody can read any more what was shared');
  await deleted.getByRole('button', { name: 'Undo' }).click();
  await expect(message(page, '“Raft” is private now')).toContainText('the link is the same');
  await expect.poll(statusNow).toBe(404);
  await page.goto('/tech/concepts/cpt_raft');
  await expect(page.getByLabel('Name')).toHaveText('Raft');
  await expect(sharedButton(page)).toHaveCount(0);

  await share(page);
  expect(await statusNow()).toBe(200);
  await remove();
  await expect(deleted).toBeVisible();
  await waitUntilSaved(page);
  expect(await statusNow()).toBe(404);
  await page.goto('/tech/trash');
  await page.getByRole('button', { name: 'Restore' }).first().click();
  await expect(message(page, 'Restored “Raft”')).toContainText('Only you can read it');
  await waitUntilSaved(page);
  expect(await statusNow()).toBe(404);
  await context.close();
});

const text = (words: string) => ({ type: 'text' as const, text: words, styles: {} });
const link = (href: string, words: string) => ({
  type: 'link' as const,
  href,
  content: [text(words)],
});
const block = (type: string, more: Partial<DocBlock> = {}): DocBlock => ({
  id: `b_${Math.random()}`,
  type,
  props: {},
  children: [],
  ...more,
});

/** A picture of one point, or a file with this content. */
async function upload({ url, createKey }: TestServer, name: string, type: string, body: string) {
  const answer = await fetch(`${url}/api/v1/files?name=${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await createKey('write')}`, 'Content-Type': type },
    body: Buffer.from(body, 'base64'),
  });
  return ((await answer.json()) as { id: string }).id;
}
const POINT =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('strangers see everything that a page can have, and can follow only what is public', async ({
  page,
  browser,
  server,
}) => {
  const [image, file] = [
    await upload(server, 'passport.png', 'image/png', POINT),
    await upload(server, 'sheet.csv', 'text/csv', 'YTti'),
  ];
  await createElsewhere(server, 'drawings', {
    ...drawingWith('drw_boxes', [
      {
        id: 'a',
        words: 'Người dùng',
        link: '/concepts/cpt_raft',
        own: { customData: { note: 'Who **asks**' } },
      },
      { id: 'b', words: 'Máy chủ', x: 400 },
      { id: 'c', type: 'arrow', words: 'HTTP', from: 'a', to: 'b' },
    ]),
  });
  const map = {
    branches: [
      { id: 'root', text: 'Centre' },
      { id: 'x', parent: 'root', text: 'Folded', isFolded: true, side: 'right' },
      { id: 'y', parent: 'x', text: 'Inside of it', note: 'A note on a branch' },
    ],
    lines: [],
  };
  await createElsewhere(server, 'drawings', {
    id: 'drw_map',
    content: JSON.stringify({
      format: MINDMAP_FORMAT,
      formatVersion: 1,
      scene: map,
      files: {},
      plainText: '',
    }),
    preview: null,
    conflicts: '[]',
    plainText: '',
    ...DATES,
  });
  const noted = { ...text('noted words'), styles: { note: 'See [Raft](/concepts/cpt_raft)' } };
  await createElsewhere(server, 'documents', {
    id: 'doc_cpt_everything',
    format: 'blocks',
    formatVersion: 1,
    plainText: '',
    ...DATES,
    blocks: JSON.stringify([
      block('paragraph', {
        props: { note: 'On the whole line' },
        content: [
          link('/concepts/cpt_raft', 'Raft'),
          text(', '),
          link('/concepts/cpt_pod', 'a Pod'),
          text(', '),
          link('https://kafka.example/docs', 'Kafka'),
        ],
      }),
      block('paragraph', { content: [noted] }),
      block('toggleListItem', {
        content: [text('Open me')],
        children: [block('paragraph', { content: [text('Hidden at first')] })],
      }),
      block('codeBlock', { props: { language: 'java' }, content: [text('final int a = 1;')] }),
      block('question', { props: { href: '/concepts/cpt_question' } }),
      block('mermaid', { props: { code: 'graph TD; A-->B', name: 'Flow' } }),
      block('image', {
        props: { url: `attachment:${image}`, name: 'passport.png', caption: 'A picture' },
      }),
      block('file', { props: { url: `attachment:${file}`, name: 'sheet.csv' } }),
      block('drawing', { props: { drawingId: 'drw_boxes', caption: 'Boxes' } }),
      block('drawing', { props: { drawingId: 'drw_map', caption: 'A map' } }),
      block('paragraph', { content: [text(`A long word: ${'x'.repeat(400)}`)] }),
    ]),
  });
  await createElsewhere(
    server,
    'concepts',
    conceptWith('cpt_question', 'What is a partition?\nAnd why?', { documentId: null }),
    conceptWith('cpt_everything', 'Everything 🎯', { missed: 'What he misses' }),
  );
  await visit(page, '/tech/concepts/cpt_everything');
  const address = await share(page);
  await visit(page, '/tech/concepts/cpt_raft');
  await share(page);

  for (const colorScheme of ['light', 'dark'] as const) {
    const {
      page: reader,
      context,
      problems,
    } = await openStranger(browser, {
      colorScheme,
      viewport: { width: colorScheme === 'light' ? 1200 : 420, height: 900 },
    });
    await reader.goto(address);
    await expect(reader.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Everything 🎯');
    await expect(reader.getByRole('link', { name: 'Kafka' })).toHaveAttribute(
      'href',
      'https://kafka.example/docs',
    );
    await expect(reader.getByText('a Pod')).toBeVisible();
    await expect(reader.getByRole('link', { name: 'a Pod' })).toHaveCount(0);
    await expect(reader.getByText('What is a partition?')).toContainText('And why?');
    await expect(reader.getByRole('link', { name: 'What is a partition?' })).toHaveCount(0);
    await expect(reader.getByRole('link', { name: 'Mermaid · Flow' })).toHaveAttribute(
      'href',
      /^https:\/\/mermaid\.live\//,
    );
    await reader.getByText('Open me').click();
    await expect(reader.getByText('Hidden at first')).toBeVisible();

    const picture = reader.locator('.doc-file img');
    await expect.poll(() => picture.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBe(1);
    const downloading = reader.waitForEvent('download');
    await reader.getByRole('link', { name: 'sheet.csv' }).click();
    expect((await downloading).suggestedFilename()).toBe('sheet.csv');

    const boxes = reader.getByRole('figure').filter({ hasText: 'Boxes' });
    await expect(boxes.getByRole('img', { name: 'Boxes' })).toBeVisible({ timeout: 20_000 });
    await boxes.getByRole('button', { name: 'Note on Người dùng' }).hover();
    await expect(
      reader.getByRole('dialog', { name: 'Note on Người dùng' }).locator('strong'),
    ).toHaveText('asks');
    const mindmap = reader.getByRole('figure').filter({ hasText: 'A map' });
    await expect(mindmap.getByText('Inside of it')).toBeVisible();
    await mindmap
      .getByRole('button', { name: 'Show large: A map' })
      .click({ position: { x: 5, y: 5 } });
    await expect(reader.getByRole('dialog', { name: 'A map' }).getByText('Centre')).toBeVisible();
    await reader.keyboard.press('Escape');
    await expect(reader.getByRole('dialog', { name: 'A map' })).toHaveCount(0);

    await reader.getByText('noted words').hover();
    const note = reader.getByRole('dialog', { name: 'Note on “noted words”' });
    await expect(note.getByRole('link', { name: 'Raft' })).toHaveAttribute('href', '/cpt_raft');
    await expect(reader.getByRole('button', { name: 'Note on this block' })).toBeVisible();
    // Nothing reaches out of the window.
    expect(
      await reader.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    const html = await reader.content();
    for (const secret of ['passport', 'What he misses', 'cpt_pod', 'cpt_question']) {
      expect(html, secret).not.toContain(secret);
    }

    await boxes.getByRole('button', { name: 'Open the page of Người dùng' }).click();
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Raft');
    await reader.goBack();
    await reader.getByRole('link', { name: 'Raft', exact: true }).click();
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Raft');
    expect(problems).toEqual([]);
    await context.close();
  }
});

test('a shared graph shows a line that he draws on a private page, and he was told so', async ({
  page,
  browser,
  server,
}) => {
  await visit(page, '/tech/concepts/cpt_how-kubernetes-works');
  const address = await share(page);
  await expect(message(page, /^Link to .* copied$/)).toContainText(
    'every line between its concepts, with its note, wherever you draw it',
  );
  const { page: reader, context } = await openStranger(browser);
  await reader.goto(address);
  const graph = reader.getByRole('figure').first();
  await expect(graph.getByText('Scheduler', { exact: true })).toBeVisible();
  await expect(graph.getByText('hỏi trước')).toHaveCount(0);
  const line = { directed: true, typeId: 'rlt_uses', note: '', ...DATES };
  await createElsewhere(server, 'relationships', {
    ...line,
    id: 'rel_private',
    sourceId: 'cpt_scheduler',
    targetId: 'cpt_kubelet',
    label: 'hỏi trước',
  });
  await reader.reload();
  await expect(graph.getByText('hỏi trước')).toBeVisible();
  await context.close();
});

test('when "Undo all" puts words back into a shared page, the message says that others see them', async ({
  page,
  server,
}) => {
  const ai = await connectAi(server, 'ChatGPT');
  const job = 'Take out what is private';
  await ai('edit_text', {
    job,
    id: 'cpt_raft',
    changes: [{ action: 'add_at_end', markdown: 'One more line' }],
  });
  await visit(page, '/tech/concepts/cpt_raft');
  await share(page);
  await page.goto('/ai-activity');
  await press(page, 'Undo all', job);
  await expect(message(page, `Undone: “${job}”`)).toContainText(
    '“Raft” is shared: others see how it is now.',
  );
});

test.describe('without a connection', () => {
  test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED/ });

  test('nothing becomes public that is not saved', async ({ page, context, browser }) => {
    await visit(page, '/tech/concepts/cpt_raft');
    await context.setOffline(true);
    await page.getByLabel('Name').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Another name');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Concept actions' }).click();
    await choose(page, 'Share');
    await expect(message(page, '“Another name” could not be shared')).toContainText(
      'not saved yet',
    );
    await context.setOffline(false);
    await waitUntilSaved(page);
    const address = await share(page);
    const { page: reader, context: other } = await openStranger(browser);
    await reader.goto(address);
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Another name');
    await other.close();
  });
});
