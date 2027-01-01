import { backupWithMistake, CORRECTION, download, REPLACING } from './backups';
import { expect, newConcept, reload, test, waitUntilSaved } from './fixtures';

test.describe('settings', () => {
  test('the theme applies at once and is remembered', async ({ page }) => {
    await page.goto('/settings/appearance');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await reload(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('what is chosen on one computer applies on the others', async ({ page, browser }) => {
    await page.goto('/settings/appearance');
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
    const nameOf = (index: number) => topics.nth(index).getByLabel('Name of the topic');
    const java = page.getByRole('button', { name: 'Actions for Java', exact: true });
    await expect(nameOf(0)).toHaveValue('Databases');
    await java.click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(nameOf(0)).toHaveValue('Java');
    await nameOf(0).fill('Java 25');
    await nameOf(0).press('Enter');

    await page.getByRole('button', { name: 'Actions for Java 25' }).click();
    await page.getByRole('menuitem', { name: 'Delete topic' }).click();
    await expect(nameOf(0)).not.toHaveValue('Java 25');
    await page.goto('/concepts/cpt_java-memory');
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveText('Java memory');
  });

  test('a new kind of line can be used', async ({ page }) => {
    await page.goto('/settings/relationships');
    await page.getByRole('button', { name: 'Add kind' }).click();
    const wording = page.getByLabel('Wording', { exact: true }).last();
    await wording.fill('replaces');
    await wording.press('Enter');
    await reload(page);

    await page.goto('/concepts/cpt_rate-limiter');
    await page.getByRole('button', { name: 'Change line' }).first().click();
    await page.getByRole('menuitem', { name: 'Kind' }).click();
    await page.getByRole('menuitem', { name: 'replaces' }).click();
    const lines = page.getByRole('region', { name: 'Lines' });
    await expect(lines.getByRole('heading', { name: 'replaces' })).toBeVisible();
  });
});

test.describe('data', () => {
  test('in a backup is checked and compared before it replaces anything', async ({ page }) => {
    const backup = await backupWithMistake(page);
    await page.goto('/folders/fol_everything');
    await newConcept(page, 'Written since');
    await waitUntilSaved(page);
    await page.goto('/settings/data');
    const choose = () => page.getByLabel('Backup file').setInputFiles(backup);
    const dialog = page.getByRole('dialog', { name: /with this backup/ });
    await choose();
    await expect(dialog.getByRole('row', { name: 'Concepts 72 73' })).toBeVisible();
    await expect(dialog).toContainText('The current data was changed later');
    await expect(dialog.getByRole('list', { name: 'Differences' })).toHaveText(CORRECTION);
    await page.keyboard.press('Escape');
    await expect(page.getByText(/^73 concepts/)).toBeVisible();

    await choose();
    await dialog.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText('72 concepts, 80 lines, 5 folders')).toBeVisible(REPLACING);

    // By accident, everything that was written since then would seem to be gone.
    await choose();
    await expect(dialog.getByRole('alert')).toContainText('you are working with it now');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Bring back…' }).click();
    await Promise.all([
      page.waitForEvent('load', REPLACING),
      page.getByRole('button', { name: 'Bring back', exact: true }).click(),
    ]);
    await expect(page.getByText(/^73 concepts/)).toBeVisible(REPLACING);
    await choose();
    await expect(dialog.getByRole('alert')).toContainText('you can bring it back');
  });

  test('says how much space it takes', async ({ page }) => {
    await page.goto('/settings/data');
    await expect(page.getByText(/with earlier data: \d+(\.\d)? [kM]B\.$/)).toBeVisible();
    await expect(page.getByText(/^\d+ images? .*files?: .* of 9 GB\.$/)).toBeVisible();
    await expect(page.getByText(/Almost full/)).toHaveCount(0);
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
    const backup = await (await download(page, 'Download')).path();
    const choose = page.getByRole('button', { name: 'Choose file…' });
    let fail = () => {};
    const isFailing = new Promise<void>((resolve) => (fail = resolve));
    await page.route('**/api/v1/workspaces', async (route) => {
      await isFailing;
      await route.fulfill({
        status: 400,
        json: { error: { code: 'invalid', message: 'The server said no.' } },
      });
    });
    await page.getByLabel('Backup file').setInputFiles(backup);
    await page.getByRole('button', { name: 'Restore backup' }).click();
    const progress = page.getByRole('dialog', { name: 'One moment' });
    await expect(progress.getByRole('progressbar', { name: 'Restoring the backup' })).toBeVisible();
    await expect(progress.getByRole('button')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    // A shortcut that leads to another page.
    await page.keyboard.press('g');
    await page.keyboard.press('d');
    await expect(progress).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/data$/);

    fail();
    const message = page.getByRole('dialog', { name: 'The backup could not be restored' });
    await expect(message).toContainText('The server said no. The current data is unchanged.');
    await message.getByRole('button', { name: 'OK' }).click();
    await expect(message).toHaveCount(0);
    await expect(choose).toBeVisible();
    await expect(page.getByText('72 concepts, 80 lines, 5 folders')).toBeVisible();
  });

  test('goes on where the daily limit of the server has stopped it', async ({ page }) => {
    await page.goto('/settings/data');
    const backup = await (await download(page, 'Download')).path();
    const sent: string[] = [];
    let limit = 2;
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
    await expect(page.getByText('72 concepts, 80 lines, 5 folders')).toBeVisible();

    limit = Number.POSITIVE_INFINITY;
    await restore();
    await expect(page.getByRole('button', { name: 'Bring back…' })).toBeVisible(REPLACING);
    await expect(page.getByText('72 concepts, 80 lines, 5 folders')).toBeVisible();
    expect(sent.length).toBeGreaterThan(2);
    expect(new Set(sent).size).toBe(sent.length);
  });
});
