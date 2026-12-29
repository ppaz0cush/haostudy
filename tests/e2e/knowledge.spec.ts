import type { Page } from '@playwright/test';
import { expect, reload, test, waitUntilSaved } from './fixtures';

const grid = (page: Page) => page.getByRole('grid', { name: 'Concepts' });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Concept' });

/** What a page notices of another window or tab: the field loses the focus, but remains the active element. */
const switchWindow = (page: Page) =>
  page.evaluate(() => {
    document.activeElement!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });

test.describe('knowledge', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/knowledge');
    await expect(grid(page)).toBeVisible();
  });

  test('a concept is added to a board, which then says that it is there', async ({ page }) => {
    await page.getByLabel('Filter concepts').fill('hateoas');
    const concept = grid(page).getByRole('row', { name: /HATEOAS/ });
    const chooseBoard = async () => {
      await concept.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Add to board' }).click();
      await page.getByRole('combobox', { name: 'Boards' }).fill('java core');
    };
    await chooseBoard();
    const board = page.getByRole('option', { name: /Java Core/ });
    await expect(board).not.toContainText('already there');
    await board.click();
    await expect(page.getByText('Added 1 concept to “Java Core”')).toBeVisible();
    await chooseBoard();
    await expect(board).toContainText('already there');
  });

  test('a concept leads to its references', async ({ page }) => {
    await page.getByLabel('Filter concepts').fill('hateoas');
    await grid(page).getByRole('link', { name: 'HATEOAS' }).first().click();
    await panel(page).getByRole('button', { name: 'Add link' }).click();
    await page.getByRole('textbox', { name: 'Address' }).fill('martinfowler.com/articles');
    await page.getByPlaceholder('Title (optional)').fill('Maturity model');
    await page.keyboard.press('Enter');
    const link = panel(page).getByRole('link', { name: 'Maturity model' });
    await expect(link).toHaveAttribute('href', 'https://martinfowler.com/articles');
    await reload(page);
    await expect(link).toBeVisible();
  });

  test('a new concept keeps its properties and document after a reload', async ({ page }) => {
    await grid(page).focus();
    await page.keyboard.press('c');
    await page.keyboard.type('Phantom Reservation');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Title')).toHaveValue('Phantom Reservation');

    await panel(page).getByLabel('Description').fill('Two transactions break a rule together.');
    await panel(page).getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Learning' }).click();
    await panel(page).locator('.bn-editor').click();
    await page.keyboard.type('Snapshot isolation does not prevent it.');

    await reload(page);
    await expect(panel(page).getByLabel('Title')).toHaveValue('Phantom Reservation');
    await expect(panel(page).getByLabel('Description')).toHaveValue(
      'Two transactions break a rule together.',
    );
    await expect(panel(page).getByRole('button', { name: 'Status' })).toContainText('Learning');
    await expect(panel(page)).toContainText('Snapshot isolation does not prevent it.');
  });

  test('after creating a concept, typing goes into its document', async ({ page }) => {
    await grid(page).focus();
    await page.keyboard.press('c');
    await page.keyboard.type('Gap locks');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Title')).toHaveValue('Gap locks');
    // Its first letter is the shortcut for another concept.
    await page.keyboard.type('Close the space between two rows.');
    await expect(panel(page).locator('.bn-editor')).toHaveText('Close the space between two rows.');
  });

  test('what is typed while the editor is still loading is not lost', async ({ page }) => {
    // As from a server far away, right after the start.
    let arrive = () => {};
    const hasArrived = new Promise<void>((resolve) => (arrive = resolve));
    await page.route('**/assets/SafeEditor-*.js', async (route) => {
      await hasArrived;
      await route.continue();
    });
    await page.reload();
    await grid(page).focus();
    await page.keyboard.press('c');
    await page.keyboard.type('Gap locks');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Title')).toHaveValue('Gap locks');
    await page.keyboard.type('Close the space between two rows.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Questions and gaps');
    await expect(panel(page).locator('.bn-editor')).toHaveCount(0);
    arrive();
    await expect(panel(page).locator('.bn-editor p')).toHaveText([
      'Close the space between two rows.',
      'Questions and gaps',
    ]);
    await page.keyboard.type(', and more.');
    await expect(panel(page).locator('.bn-editor')).toContainText('Questions and gaps, and more.');
    await waitUntilSaved(page);
    await reload(page);
    await expect(panel(page).locator('.bn-editor')).toContainText('Questions and gaps, and more.');
  });

  const WAYS_TO_LEAVE = {
    'reloading the page': (page: Page) => page.reload(),
    'going to the next concept': (page: Page) => page.keyboard.press('Alt+ArrowDown'),
    'going back': (page: Page) => page.goBack(),
  };
  for (const [way, leave] of Object.entries(WAYS_TO_LEAVE)) {
    test(`a title that was typed just before ${way} is kept`, async ({ page }) => {
      await page.getByLabel('Filter concepts').fill('redis');
      await grid(page).getByRole('link', { name: 'Redis Cluster', exact: true }).click();
      const title = panel(page).getByLabel('Title');
      await expect(title).toHaveValue('Redis Cluster');
      await title.press('End');
      await page.keyboard.type(' in practice');
      await leave(page);

      await page.getByLabel('Filter concepts').fill('in practice');
      await expect(grid(page)).toHaveAttribute('aria-rowcount', '1');
      await expect(
        grid(page).getByRole('link', { name: 'Redis Cluster in practice' }),
      ).toBeVisible();
    });
  }

  for (const { kind, page: a, panel: b, field } of [
    { kind: 'concept', page: 'cpt_redis-cluster', panel: 'cpt_rate-limiting', field: 'Title' },
    { kind: 'question', page: 'qst_redis-01', panel: 'qst_redis-05', field: 'Question' },
  ]) {
    test(`the title of a ${kind} is not saved in the one that takes its page`, async ({ page }) => {
      const title = page.getByRole('main').getByLabel(field, { exact: true });
      await page.goto(`/${kind}s/${b}`);
      const titleOfB = await title.inputValue();
      await page.goto(`/${kind}s/${a}?peek=${kind}:${b}`);
      const titleOfA = await title.inputValue();
      await title.press('Control+End');
      await page.keyboard.type(' (mine)');
      await page.keyboard.press('Control+Shift+E');
      await expect(page).toHaveURL(new RegExp(`/${kind}s/${b}$`));
      await expect(title).toHaveValue(titleOfB);
      await title.blur();

      await reload(page);
      await expect(title).toHaveValue(titleOfB);
      await page.goto(`/${kind}s/${a}`);
      await expect(title).toHaveValue(`${titleOfA} (mine)`);
    });
  }

  test('opening a row does not move it away from the pointer', async ({ page }) => {
    const link = grid(page).getByRole('link', { name: 'Amazon Kinesis', exact: true });
    const before = await link.boundingBox();
    await link.click();
    await expect(panel(page).getByLabel('Title')).toHaveValue('Amazon Kinesis');
    expect((await link.boundingBox())!.y).toBe(before!.y);
    await panel(page).getByRole('button', { name: 'Close' }).click();
    await expect(panel(page)).toHaveCount(0);
    expect((await link.boundingBox())!.y).toBe(before!.y);
  });

  test('the arrow keys reach the rows from everywhere and never lead out of sight', async ({
    page,
  }) => {
    const active = () =>
      grid(page).evaluate((table) => {
        const row = document.getElementById(table.getAttribute('aria-activedescendant') ?? '');
        if (!row) return null;
        const [inner, outer] = [row.getBoundingClientRect(), table.getBoundingClientRect()];
        const header = table.querySelector('[role=columnheader]')!.getBoundingClientRect();
        const isVisible =
          inner.top >= header.bottom - 1 && inner.bottom <= outer.top + table.clientHeight + 1;
        return { title: row.querySelector('a')?.textContent, isVisible };
      });
    await page.getByRole('link', { name: 'Knowledge', exact: true }).click();
    const names = await grid(page).getByRole('link').allInnerTexts();
    await page.keyboard.press('ArrowDown');
    expect(await active()).toEqual({ title: names[0], isVisible: true });
    for (let presses = 0; presses < 40; presses++) {
      await page.keyboard.press('ArrowDown');
      expect((await active())!.isVisible).toBe(true);
    }
    for (let presses = 0; presses < 40; presses++) {
      await page.keyboard.press('ArrowUp');
      expect((await active())!.isVisible).toBe(true);
    }
    expect((await active())!.title).toBe(names[0]);

    await page.getByLabel('Filter concepts').fill('token bucket');
    await expect(grid(page).getByRole('link', { name: 'Token Bucket' })).toBeVisible();
    const firstMatch = await grid(page).getByRole('link').first().innerText();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Title')).toHaveValue(firstMatch);
  });

  test('looking something up in another window does not interrupt renaming', async ({ page }) => {
    const names = grid(page).getByRole('link');
    const field = grid(page).getByLabel('Title');
    const first = await names.first().innerText();
    await grid(page).focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('F2');
    // The table is sorted by name, so the row moves to its end as soon as this is saved.
    await page.keyboard.type('Zero');
    await switchWindow(page);
    await expect(names.first()).not.toHaveText(first);
    await expect(field).toBeFocused();
    await page.keyboard.type(' downtime');
    await expect(field).toHaveValue('Zero downtime');
    await expect(field).toBeInViewport();

    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(grid(page)).toBeFocused();
    await page.keyboard.press('Home');
    await expect(names.first()).toHaveText(first);
  });

  test('a renamed row that leaves the table does not take the keyboard when it is back', async ({
    page,
  }) => {
    const filter = page.getByLabel('Filter concepts');
    await filter.fill('Redis Cluster');
    await grid(page).focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('F2');
    await page.keyboard.type('Sharding');
    await switchWindow(page);
    await expect(grid(page).getByLabel('Title')).toHaveCount(0);
    await filter.fill('Shard');
    await expect(grid(page).getByRole('link', { name: 'Sharding', exact: true })).toBeVisible();
    await expect(filter).toBeFocused();
  });

  test('typing an existing name opens that concept instead of a duplicate', async ({ page }) => {
    await grid(page).focus();
    await page.keyboard.press('c');
    await page.keyboard.type('token bucket');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/cpt_token-bucket/);
  });

  test('a connection is shown at both of its ends', async ({ page }) => {
    await page.goto('/concepts/cpt_alert-fatigue');
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByLabel('Kind of connection').selectOption({ label: 'uses …' });
    await page.getByRole('combobox', { name: 'Which concept?' }).fill('observability');
    await page.keyboard.press('Enter');
    const connections = page.getByRole('region', { name: 'Connections' });
    await expect(connections.getByRole('link', { name: 'Observability' })).toBeVisible();

    await reload(page);
    await connections.getByRole('link', { name: 'Observability' }).click();
    await panel(page).getByRole('tab', { name: 'Connections' }).click();
    await expect(panel(page).getByRole('heading', { name: 'used by' })).toBeVisible();
    await expect(panel(page).getByRole('link', { name: 'Alert Fatigue' })).toBeVisible();
  });

  test('the table is as it was left when somebody comes back to it', async ({ page, context }) => {
    const table = grid(page);
    const all = await table.getAttribute('aria-rowcount');
    await page.getByLabel('Filter concepts').fill('re');
    await expect(table).not.toHaveAttribute('aria-rowcount', all!);
    const header = page.getByRole('columnheader', { name: 'Concept' });
    await header.click();
    await expect(header).toHaveAttribute('aria-sort', 'descending');
    const row = table.getByRole('row').nth(3);
    const [rows, order] = [await table.getAttribute('aria-rowcount'), await row.innerText()];
    const link = row.getByRole('link').first();
    const title = await link.innerText();
    const opened = context.waitForEvent('page');
    await link.click({ modifiers: ['Control'] });
    const tab = await opened;
    await expect(tab.getByRole('main').getByLabel('Title')).toHaveValue(title);
    await tab.close();

    const scrollTop = () => table.evaluate((element) => element.scrollTop);
    await table.evaluate((element) => element.scrollTo(0, 600));
    await expect(row).not.toHaveText(order, { useInnerText: true });
    await page.getByRole('link', { name: 'Questions' }).first().click();
    await expect(page.getByRole('grid', { name: 'Questions' })).toBeVisible();
    await page.goBack();
    await expect.poll(scrollTop).toBe(600);

    await reload(page);
    await expect(page.getByLabel('Filter concepts')).toHaveValue('re');
    await expect(table).toHaveAttribute('aria-rowcount', rows!);
    await expect(row).toHaveText(order, { useInnerText: true });
  });

  test('a changed view can be saved and restored', async ({ page }) => {
    await page.getByRole('button', { name: 'Filter by status' }).click();
    await page.getByRole('checkbox', { name: 'Editing' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
    await page.getByLabel('View name').fill('To repeat');
    await page.keyboard.press('Enter');
    const saved = await grid(page).getAttribute('aria-rowcount');
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await expect(grid(page)).not.toHaveAttribute('aria-rowcount', saved!);
    await reload(page);
    await page.getByRole('tab', { name: 'To repeat' }).click();
    await expect(grid(page)).toHaveAttribute('aria-rowcount', saved!);
  });

  test('many views stay in one line, and the others are found by name', async ({ page }) => {
    const views = page.getByRole('tablist', { name: 'Views' });
    const tabs = views.getByRole('tab');
    const others = page.getByRole('button', { name: /^\d+ more$/ });
    const current = views.getByRole('tab', { selected: true });
    const addView = async (name: string) => {
      await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
      await page.getByLabel('View name').fill(name);
      await page.keyboard.press('Enter');
      await expect(current).toHaveText(name);
    };
    for (let index = 1; index <= 9; index++) await addView(`A view with a long name, ${index}`);
    await page.getByLabel('Filter concepts').fill('cache');
    await addView('Caching');

    await expect(others).toBeVisible();
    expect(await tabs.count()).toBeLessThan(10);
    const isCut = () => views.evaluate((row) => row.scrollWidth > row.clientWidth);
    expect(await isCut()).toBe(false);

    // Neither filtering nor what it offers moves a tab, and the current one keeps the changes.
    const places = () => tabs.evaluateAll((all) => all.map((tab) => tab.getBoundingClientRect().x));
    const before = await places();
    await page.getByLabel('Filter concepts').fill('cache aside');
    await expect(page.getByRole('button', { name: 'Update view' })).toBeVisible();
    expect(await places()).toEqual(before);
    await current.click();
    await expect(page.getByLabel('Filter concepts')).toHaveValue('cache aside');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByLabel('Filter concepts')).toHaveValue('cache');

    // The order decides which views are in sight.
    // Just behind the middle of the first one.
    const { width } = (await tabs.first().boundingBox())!;
    await current.dragTo(tabs.first(), { targetPosition: { x: width - 4, y: 10 } });
    await expect(tabs.nth(1)).toHaveText('Caching');
    await reload(page);
    await expect(tabs.nth(1)).toHaveText('Caching');

    await others.click();
    await page.keyboard.type('name, 9');
    await page.keyboard.press('Enter');
    await expect(current).toHaveText('A view with a long name, 9');
    await expect(page.getByLabel('Filter concepts')).toHaveValue('');
  });

  test('the last tab of a full row can be renamed', async ({ page }) => {
    const tabs = page.getByRole('tablist', { name: 'Views' }).getByRole('tab');
    for (let index = 1; index <= 17; index++) {
      await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
      await page.getByLabel('View name').fill(`V${index}`);
      await page.keyboard.press('Enter');
    }
    await tabs.first().click();
    await expect(page.getByRole('button', { name: /^\d+ more$/ })).toBeVisible();
    await tabs.last().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Rename view' }).click();
    await page.getByLabel('View name').fill('Java');
    await page.keyboard.press('Enter');
    await expect(tabs.filter({ hasText: 'Java' })).toBeVisible();
  });

  test('views are renamed, moved and deleted in their list', async ({ page }) => {
    const tabs = page.getByRole('tablist', { name: 'Views' }).getByRole('tab');
    await grid(page).focus();
    await page.keyboard.press('v');
    await page.keyboard.type('by topic');
    await page.keyboard.press('F2');
    await page.getByLabel('View name').fill('Everything by topic');
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: 'Everything by topic' }).hover();
    await page.getByTitle('Edit Everything by topic').click();
    await page.getByRole('button', { name: 'Move to the front' }).click();
    await expect(tabs.first()).toHaveText('Everything by topic');

    await page.getByRole('option', { name: 'Priority gaps' }).hover();
    await page.getByTitle('Edit Priority gaps').click();
    await page.getByRole('button', { name: 'Delete view' }).click();
    await expect(page.getByRole('option')).toHaveText(['Everything by topic', 'All']);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(tabs).toHaveText(['Everything by topic', 'All', 'Priority gaps']);
  });

  test('the first view is renamed, changed, moved and deleted like any other', async ({ page }) => {
    const tabs = page.getByRole('tablist', { name: 'Views' }).getByRole('tab');
    const menu = async (tab: string, entry: string) => {
      await tabs.filter({ hasText: tab }).click({ button: 'right' });
      await page.getByRole('menuitem', { name: entry }).click();
    };
    await menu('All', 'Rename view');
    await page.getByLabel('View name').fill('Tất cả');
    await page.keyboard.press('Enter');
    await expect(tabs).toHaveText(['Tất cả', 'Priority gaps', 'By topic']);
    await page.getByLabel('Filter concepts').fill('cache');
    await page.getByRole('button', { name: 'Update view' }).click();
    await tabs
      .filter({ hasText: 'By topic' })
      .dragTo(tabs.first(), { targetPosition: { x: 3, y: 10 } });
    await expect(tabs).toHaveText(['By topic', 'Tất cả', 'Priority gaps']);

    await tabs.filter({ hasText: 'Priority gaps' }).click();
    await reload(page);
    await tabs.filter({ hasText: 'Tất cả' }).click();
    await expect(page.getByLabel('Filter concepts')).toHaveValue('cache');
    // Whatever a view hides, this shows everything.
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(grid(page)).toHaveAttribute('aria-rowcount', /^5\d\d$/);

    await menu('Tất cả', 'Delete view');
    await expect(tabs.filter({ hasText: 'By topic' })).toHaveAttribute('aria-selected', 'true');
    await menu('Priority gaps', 'Delete view');
    await expect(tabs).toHaveText(['By topic']);
    await tabs.first().click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Delete view' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await reload(page);
    await expect(tabs).toHaveText(['By topic']);
  });

  test('a topic is renamed and recolored where it is chosen', async ({ page }) => {
    await page.getByLabel('Filter concepts').fill('hateoas');
    const topics = grid(page).getByRole('row').nth(1).locator('[data-column=topics]');
    const name = page.getByLabel('Topic name');
    const editWithMouse = async (topic: string) => {
      await page.getByRole('option', { name: topic }).hover();
      await page.getByTitle(`Edit ${topic}`).click();
    };
    await topics.click();
    await editWithMouse('API Design');
    await page.getByRole('radio', { name: 'Pink' }).click();
    await page.getByRole('button', { name: 'Back to all topics' }).click();
    await expect(topics.locator('[data-tone=pink]')).toHaveText('API Design');

    // Escape goes back to the list and forgets the name, Enter keeps it.
    await editWithMouse('API Design');
    await name.fill('Forget this');
    await page.keyboard.press('Escape');
    await page.keyboard.type('api design');
    await page.keyboard.press('F2');
    await name.fill('Web APIs');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(topics).toHaveText('Web APIs');
    await page.keyboard.press('Control+z');
    await expect(topics).toHaveText('API Design');

    // So does a click elsewhere, although the popover is gone at once.
    await topics.click();
    await editWithMouse('API Design');
    await name.fill('REST');
    await page.getByRole('columnheader', { name: 'Connections' }).click();
    await expect(name).toHaveCount(0);
    await reload(page);
    await expect(topics.locator('[data-tone=pink]')).toHaveText('REST');
  });

  test('deleting a topic keeps its concepts, and a table does not stay filtered by it', async ({
    page,
  }) => {
    const all = await grid(page).getAttribute('aria-rowcount');
    await page.getByRole('button', { name: 'Filter by topic' }).click();
    const kafka = page.getByRole('option', { name: 'Kafka' });
    await kafka.click();
    await expect(grid(page)).not.toHaveAttribute('aria-rowcount', all!);
    await page.getByTitle('Edit Kafka').click();
    await page.getByRole('button', { name: 'Delete topic' }).click();
    await expect(kafka).toHaveCount(0);
    await expect(grid(page)).toHaveAttribute('aria-rowcount', all!);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Undo' }).click();
    await page.goto('/topics/top_kafka');
    await page.getByRole('button', { name: 'Topic actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete topic' }).click();
    await expect(page.getByText('This topic no longer exists')).toBeVisible();
  });

  test('deleting a concept removes it everywhere and can be undone', async ({ page }) => {
    await page.getByLabel('Filter concepts').fill('hateoas');
    await grid(page)
      .getByRole('row', { name: /HATEOAS/ })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete everywhere' }).click();
    await expect(page.getByText('No concept matches these filters')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(grid(page).getByRole('row', { name: /HATEOAS/ })).toBeVisible();
  });

  test.describe('grouped by topic, where a concept can be listed more than once', () => {
    test.beforeEach(async ({ page }) => {
      await page.getByLabel('Filter concepts').fill('Rate Limiting with Redis');
      await page.getByRole('button', { name: 'View', exact: true }).click();
      await page.getByLabel('Group by').selectOption('topic');
      await page.keyboard.press('Escape');
      await expect(grid(page).getByRole('link', { name: 'Rate Limiting with Redis' })).toHaveCount(
        3,
      );
    });

    test('it is renamed at the place that was chosen', async ({ page }) => {
      const title = page.getByRole('textbox', { name: 'Title' });
      await grid(page)
        .getByRole('link', { name: 'Rate Limiting with Redis' })
        .last()
        .click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Rename' }).click();
      await expect(title).toBeFocused();
      await title.fill('Rate Limiting with Lua');
      await title.press('Enter');
      await expect(grid(page).getByRole('link', { name: 'Rate Limiting with Lua' })).toHaveCount(3);

      await page.keyboard.press('F2');
      await expect(title).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(title).toHaveCount(0);
    });

    test('the menu and Escape act on what the bar for the selection says', async ({ page }) => {
      await page.getByLabel('Filter concepts').fill('Rate Limiting');
      const all = page.getByRole('checkbox', { name: 'Select all' });
      const bar = page.getByRole('toolbar', { name: 'Actions for the selection' });
      await all.click();
      await expect(bar).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(bar).toHaveCount(0);
      await all.click();
      await expect(bar).toContainText(/\d+ concepts/);
      const selected = /\d+ concepts/.exec((await bar.textContent())!)![0];
      const menu = page.getByRole('menu');
      const listed = grid(page).getByRole('link', { name: 'Rate Limiting with Redis' });
      await listed.first().click({ button: 'right' });
      await expect(menu).toContainText(selected);
      await page.keyboard.press('Escape');
      await grid(page)
        .getByRole('button', { name: /^Redis/ })
        .click();
      await expect(listed).toHaveCount(2);
      await listed.first().click({ button: 'right' });
      await expect(menu).toContainText(selected);
    });
  });
});
