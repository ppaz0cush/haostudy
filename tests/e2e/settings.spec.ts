import { fillBrowser, oldConcept, storedConcepts } from './earlier-version';
import { expect, node, openBoard, reload, test } from './fixtures';

/** Everything is stored, read back and loaded again, which takes a while on a busy machine. */
const REPLACING = { timeout: 30_000 };

test.describe('settings', () => {
  test('the theme applies at once and is remembered', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await reload(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('what is chosen on one computer applies on the others', async ({ page, browser }) => {
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Light' }).click();
    await page.getByRole('switch', { name: 'Show grid' }).click();
    const cookies = await page.context().cookies();
    const other = await browser.newContext({ storageState: { cookies, origins: [] } });
    const elsewhere = await other.newPage();
    await elsewhere.goto(page.url());
    await expect(elsewhere.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(elsewhere.getByRole('switch', { name: 'Show grid' })).not.toBeChecked();

    // Coming back to the first one is enough to see what was changed in the meantime.
    await elsewhere.getByRole('radio', { name: 'System' }).click();
    await elsewhere.getByRole('radio', { name: 'Dark' }).click();
    await expect(elsewhere.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark', { timeout: 500 });
    }).toPass();
    await other.close();
  });

  test('topics are renamed, reordered, and deleted without losing their content', async ({
    page,
  }) => {
    await page.goto('/settings/topics');
    const topics = page.getByRole('region', { name: 'Topics' }).getByRole('listitem');
    await topics.nth(1).getByLabel('Topic name').fill('Apache Kafka');
    await topics.nth(1).getByLabel('Topic name').press('Enter');
    await page.getByRole('button', { name: 'Actions for Apache Kafka' }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(topics.first().getByLabel('Topic name')).toHaveValue('Apache Kafka');

    await page.getByRole('button', { name: 'Actions for Apache Kafka' }).click();
    await page.getByRole('menuitem', { name: 'Delete topic' }).click();
    await expect(topics.first().getByLabel('Topic name')).toHaveValue('Redis');
    await page.goto('/concepts/cpt_kafka-topic');
    await expect(page.getByLabel('Title')).toHaveValue('Kafka Topic');
  });

  test('a new kind of connection can be used on a board', async ({ page }) => {
    await page.goto('/settings/relationships');
    await page.getByRole('button', { name: 'Add kind' }).click();
    const wording = page.getByLabel('Wording', { exact: true }).last();
    await wording.fill('replaces');
    await wording.press('Enter');
    await reload(page);

    await openBoard(page, 'redis-overview');
    await node(page, 'valkey').click();
    await page.keyboard.press('r');
    await page.getByLabel('Kind of connection').selectOption({ label: 'replaces …' });
    await page.getByRole('combobox', { name: 'Which concept?' }).fill('memcached');
    await page.keyboard.press('Enter');
    await expect(page.locator('.relationship-strong')).toContainText('replaces');
  });
});

test.describe('data', () => {
  test('from an earlier version is checked and compared before it replaces anything', async ({
    page,
  }) => {
    await fillBrowser(page);
    await page.goto('/settings/data');
    const found = page.getByRole('region', { name: 'Data of earlier versions in this browser' });
    await expect(found.getByText('1 concept, 0 questions, 0 boards')).toHaveCount(2);
    for (const name of ['Download the data in this browser', /^Download the data: Replaced on/]) {
      const started = page.waitForEvent('download');
      await found.getByRole('button', { name }).click();
      expect((await started).suggestedFilename()).toMatch(/^haostudy-browser-data.*\.zip$/);
    }

    const importIt = found.getByRole('button', { name: 'Import…' });
    const dialog = page.getByRole('dialog', { name: /with the data from this browser/ });
    await importIt.click();
    await expect(dialog.getByRole('row', { name: 'Concepts 2 539' })).toBeVisible();
    await expect(dialog).toContainText('The current data was changed later');
    await expect(dialog.getByRole('list', { name: 'Differences' })).toHaveText(
      '2 records with a reference to something that does not exist were corrected',
    );
    await page.keyboard.press('Escape');
    await expect(importIt).toBeFocused();
    await expect(page.getByText(/^539 concepts/)).toBeVisible();

    await importIt.click();
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(page.getByText('2 concepts, 0 connections, 0 questions, 0 boards')).toBeVisible();
    expect(await storedConcepts(page)).toEqual([oldConcept]);

    // By accident, everything that was written since then would seem to be gone.
    await expect(found.getByText(/^Already imported on/)).toBeVisible();
    await importIt.click();
    await expect(dialog.getByRole('alert')).toContainText('you are working with it now');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Bring back…' }).click();
    await page.getByRole('button', { name: 'Bring back', exact: true }).click();
    await expect(page.getByText(/^539 concepts, 2/)).toBeVisible();
    await expect(found).toContainText('The copy is under “Earlier data”');
    await importIt.click();
    await expect(dialog.getByRole('alert')).toContainText('you can bring it back');
  });

  test('of earlier versions is not mentioned when there is none', async ({ page }) => {
    await page.goto('/settings/data');
    await expect(page.getByRole('heading', { name: 'Start over' })).toBeVisible();
    await expect(page.getByText(/with earlier data: \d+(\.\d)? MB\.$/)).toBeVisible();
    await expect(page.getByText(/^\d+ images? .*files?: .* of 9 GB\.$/)).toBeVisible();
    await expect(page.getByText(/Almost full/)).toHaveCount(0);
    await expect(page.getByText('Data of earlier versions in this browser')).toHaveCount(0);
  });

  test('says when there is not much space left', async ({ page }) => {
    await page.route('**/api/v1/storage', (route) =>
      route.fulfill({
        json: {
          database: { used: 430_000_000, limit: 500_000_000 },
          files: { used: 9_140_000_000, limit: 9_500_000_000, count: 1200 },
        },
      }),
    );
    await page.goto('/settings/data');
    await expect(page.getByText(/430 MB of 500 MB.*Almost full. Nothing new can/)).toBeVisible();
    // More files are stored nevertheless, and they cost money.
    await expect(
      page.getByText(
        /1,200 images and files: 9.1 GB of 9.5 GB.*Almost full. No new files can be added/,
      ),
    ).toBeVisible();
  });
});

test.describe('replacing everything', () => {
  test.use({ allowErrors: /status of (400|503)/ });

  test('blocks the app meanwhile, and changes nothing when it fails', async ({ page }) => {
    await page.goto('/settings/data');
    let fail = () => {};
    const isFailing = new Promise<void>((resolve) => (fail = resolve));
    await page.route('**/api/v1/workspaces', async (route) => {
      await isFailing;
      await route.fulfill({
        status: 400,
        json: { error: { code: 'invalid', message: 'The server said no.' } },
      });
    });
    await page.getByRole('button', { name: 'Start empty…' }).click();
    await page.getByRole('button', { name: 'Start empty', exact: true }).click();
    const progress = page.getByRole('dialog', { name: 'One moment' });
    await expect(progress.getByRole('progressbar', { name: 'Preparing' })).toBeVisible();
    await expect(progress.getByRole('button')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    // A shortcut that leads to another page.
    await page.keyboard.press('g');
    await page.keyboard.press('b');
    await expect(progress).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/data$/);

    fail();
    const message = page.getByRole('dialog', { name: 'The data could not be replaced' });
    await expect(message).toContainText('The server said no. The current data is unchanged.');
    await message.getByRole('button', { name: 'OK' }).click();
    await expect(message).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start empty…' })).toBeFocused();
    await expect(page.getByText(/^539 concepts, 2/)).toBeVisible();
  });

  test('goes on where the daily limit of the server has stopped it', async ({ page }) => {
    await page.goto('/settings/data');
    const started = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const backup = await (await started).path();
    const sent: string[] = [];
    let limit = 30;
    await page.route('**/import', async (route) => {
      if (sent.length < limit) {
        sent.push(route.request().postData()!);
        return route.fallback();
      }
      const message = 'Today’s amount is used up. It starts again at midnight UTC';
      await route.fulfill({ status: 503, json: { error: { code: 'quota', message } } });
    });
    const restore = async () => {
      await page.getByLabel('Backup file').setInputFiles(backup);
      await page.getByRole('button', { name: 'Restore backup' }).click();
    };

    await restore();
    const failure = page.getByRole('dialog', { name: 'The backup could not be restored' });
    await expect(failure).toContainText(
      /midnight UTC\. [1-9]\d% of it is stored already\. Do the same again then, and it goes on from there\. The current data is unchanged\./,
      REPLACING,
    );
    await failure.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByText(/^539 concepts, 2/)).toBeVisible();

    limit = Number.POSITIVE_INFINITY;
    await restore();
    await expect(page.getByRole('button', { name: 'Bring back…' })).toBeVisible(REPLACING);
    await expect(page.getByText(/^539 concepts, 2/)).toBeVisible();
    expect(sent.length).toBeGreaterThan(30);
    expect(new Set(sent).size).toBe(sent.length);
  });
});
