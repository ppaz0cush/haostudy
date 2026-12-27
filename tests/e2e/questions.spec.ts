import type { Locator, Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const grid = (page: Page) => page.getByRole('grid', { name: 'Questions' });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Question' });
const count = async (page: Page) => Number(await grid(page).getAttribute('aria-rowcount'));

test.describe('questions', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/questions');
    await expect(grid(page)).toBeVisible();
  });

  test('filters combine, and clearing them brings everything back', async ({ page }) => {
    const all = await count(page);
    await page.getByRole('button', { name: 'Filter by topic' }).click();
    await page.getByRole('combobox', { name: 'Topics' }).fill('kafka');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect.poll(() => count(page)).toBeLessThan(all);
    const kafka = await count(page);

    await page.getByRole('button', { name: 'Filter by confidence' }).click();
    await page.getByRole('checkbox', { name: 'Partial' }).click();
    await page.getByRole('checkbox', { name: 'Good' }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => count(page)).toBeLessThan(kafka);
    await page.getByLabel('Filter questions').fill('consumer');
    await expect.poll(() => count(page)).toBeLessThan(kafka / 2);
    await expect(grid(page).getByRole('row').nth(1)).toContainText(/consumer/i);

    await reload(page);
    await expect(page.getByLabel('Filter questions')).toHaveValue('consumer');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect.poll(() => count(page)).toBe(all);
  });

  test('shows what does not have a topic or knowledge, and what has none', async ({ page }) => {
    const all = await count(page);
    const topic = page.getByRole('button', { name: /^(Filter by topic|Topic: )/ });
    const knowledge = page.getByRole('button', { name: /^(Filter by knowledge|Knowledge: )/ });
    const cells = (column: string) => grid(page).locator(`[role=gridcell][data-column=${column}]`);

    await topic.click();
    await page.getByRole('combobox', { name: 'Topics' }).fill('kafka');
    await page.keyboard.press('Enter');
    await expect.poll(() => count(page)).toBeLessThan(all);
    const kafka = await count(page);
    await page.getByRole('radio', { name: 'Does not contain' }).click();
    await expect.poll(() => count(page)).toBe(all - kafka);
    await expect(topic).toHaveAccessibleName('Topic: not Kafka');
    await expect(cells('topics').filter({ hasText: 'Kafka' })).toHaveCount(0);
    // The arrow keys go through all four, although the list of topics comes and goes.
    await page.keyboard.press('ArrowRight');
    await expect(topic).toHaveAccessibleName('Topic: is empty');
    await expect(page.getByRole('combobox', { name: 'Topics' })).toBeHidden();
    await expect(page.getByText('No question matches these filters')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => count(page)).toBe(all);
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Contains', exact: true })).toBeFocused();
    await expect(topic).toHaveAccessibleName('Topic: Kafka');
    await page.keyboard.press('Escape');

    // One topic without a part of it, which a new question must not get.
    await knowledge.click();
    await page.getByRole('combobox', { name: 'Concepts' }).fill('consumer group');
    await page.keyboard.press('Enter');
    await page.getByRole('radio', { name: 'Does not contain' }).click();
    await page.keyboard.press('Escape');
    const name = await knowledge.getAttribute('aria-label');
    expect(name).toBe('Knowledge: not Kafka Consumer Group');
    await expect.poll(() => count(page)).toBeLessThan(kafka);
    const left = await count(page);
    await reload(page);
    await expect(knowledge).toHaveAccessibleName(name!);
    await expect.poll(() => count(page)).toBe(left);
    await page.getByRole('button', { name: 'New question' }).click();
    await page.keyboard.type('What is left?');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByRole('button', { name: 'Topics' })).toHaveText('Kafka');
    await expect(panel(page).getByRole('button', { name: 'Link knowledge' })).toBeVisible();

    await page.getByRole('button', { name: 'Clear topic filter' }).click();
    await expect(topic).toHaveAccessibleName('Filter by topic');
  });

  test('conditions with "and" and "or" are saved in a view and practiced', async ({ page }) => {
    const condition = (position: string) =>
      page.getByRole('group', { name: `Condition ${position}`, exact: true });
    const advanced = page.getByRole('button', { name: /^Advanced/ });
    const add = (name: string) => page.getByRole('button', { name, exact: true }).click();
    const chooseTopic = async (position: string, name: string) => {
      await condition(position)
        .getByRole('button', { name: /^Value/ })
        .click();
      await page.getByRole('combobox', { name: 'Topics' }).fill(name);
      await page.keyboard.press('Enter');
      // Only the list closes, and the conditions stay.
      await page.keyboard.press('Escape');
      await expect(page.getByRole('combobox', { name: 'Topics' })).toHaveCount(0);
      await expect(condition(position)).toContainText(name);
    };
    const all = await count(page);
    const cells = (column: string) => grid(page).locator(`[role=gridcell][data-column=${column}]`);

    await advanced.click();
    await add('Condition');
    await expect(condition('1').getByLabel('Field')).toBeFocused();
    // Half a condition hides nothing.
    await expect.poll(() => count(page)).toBe(all);
    await chooseTopic('1', 'Java');
    await expect.poll(() => count(page)).toBeLessThan(all);
    const java = await count(page);

    await add('Group');
    await condition('2.1').getByLabel('Field').selectOption('Priority');
    await condition('2.1')
      .getByRole('button', { name: /^Value/ })
      .click();
    await page.getByRole('checkbox', { name: 'High' }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => count(page)).toBeLessThan(java);
    const high = await count(page);
    await add('Condition in this group');
    await condition('2.2').getByLabel('Field').selectOption('Confidence');
    await condition('2.2')
      .getByRole('button', { name: /^Value/ })
      .click();
    await page.getByRole('checkbox', { name: 'Weak' }).click();
    await page.keyboard.press('Escape');
    // "or" finds more, and never leaves the topic.
    await expect.poll(() => count(page)).toBeGreaterThan(high);
    expect(await count(page)).toBeLessThan(java);
    await expect(cells('topics').filter({ hasNotText: 'Java' })).toHaveCount(0);

    await add('Condition');
    await condition('3').getByLabel('Comparison').selectOption('does not contain');
    await chooseTopic('3', 'Spring');
    await condition('3').getByRole('button', { name: 'Switch off for now' }).click();
    await page.keyboard.press('Escape');
    await expect(advanced).toHaveAccessibleName('Advanced: 3 of 4 conditions');
    const left = await count(page);

    await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
    await page.keyboard.type('Java to repeat');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'Java to repeat' })).toBeVisible();
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await expect.poll(() => count(page)).toBe(all);
    await reload(page);
    await page.getByRole('tab', { name: 'Java to repeat' }).click();
    await expect.poll(() => count(page)).toBe(left);
    await expect(advanced).toHaveAccessibleName('Advanced: 3 of 4 conditions');

    await page.getByRole('button', { name: 'New question' }).click();
    await page.keyboard.type('Does it get the topic?');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByRole('button', { name: 'Topics' })).toHaveText('Java');
    await page.getByRole('button', { name: 'Practice these' }).click();
    await expect(page.getByText(new RegExp(`^1 / ${left}$`))).toBeVisible();
  });

  test('removing the last condition ends the advanced filter', async ({ page }) => {
    const advanced = page.getByRole('button', { name: /^Advanced/ });
    await advanced.click();
    await page.getByRole('button', { name: 'Group', exact: true }).click();
    await page.getByRole('button', { name: 'Condition', exact: true }).click();
    await page.getByLabel('Join with').selectOption('or');
    await page.getByRole('button', { name: 'Remove group' }).click();
    await page.getByRole('button', { name: 'Remove this condition' }).click();
    await expect(page.getByRole('button', { name: 'Condition', exact: true })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
  });

  test('knowledge brings its topics along, and they can be removed again', async ({ page }) => {
    await page.getByRole('button', { name: 'New question' }).click();
    await page.keyboard.type('What did I miss?');
    await page.keyboard.press('Enter');
    const topics = panel(page).getByRole('button', { name: 'Topics' });
    await panel(page).getByRole('button', { name: 'Link knowledge' }).click();
    await page.getByRole('combobox', { name: 'Concepts' }).fill('topic exchange');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(topics).toContainText('RabbitMQ');
    // One step, although two things have changed.
    await page.keyboard.press('Control+z');
    await expect(topics).not.toContainText('RabbitMQ');
    await expect(panel(page).getByRole('link', { name: 'Topic Exchange' })).toHaveCount(0);
    await page.keyboard.press('Control+Shift+z');
    await expect(topics).toContainText('RabbitMQ');

    await topics.click();
    await page.getByRole('combobox', { name: 'Topics' }).fill('rabbitmq');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(topics).not.toContainText('RabbitMQ');
    await reload(page);
    await expect(panel(page).getByRole('link', { name: 'Topic Exchange' })).toBeVisible();
    await expect(topics).not.toContainText('RabbitMQ');
  });

  test('sorts by several columns', async ({ page }) => {
    await page.getByRole('columnheader', { name: 'Priority' }).click();
    await page.getByRole('columnheader', { name: 'Confidence' }).click({ modifiers: ['Shift'] });
    const first = grid(page).getByRole('row').nth(1);
    await expect(first.locator('[data-column=priority]')).toHaveText('high');
    await expect(first.getByRole('img', { name: 'Not rated' })).toBeVisible();
    await page.getByRole('columnheader', { name: 'Priority' }).click();
    await expect(first.locator('[data-column=priority]')).toHaveText('low');
  });

  test('the answer stays hidden until it is asked for, then recall is rated', async ({ page }) => {
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await grid(page).getByRole('link').first().click();
    await expect(panel(page).getByRole('button', { name: /Reveal answer/ })).toBeVisible();
    await expect(panel(page)).not.toContainText('routing keys such as');
    await page.keyboard.press('Space');
    await expect(panel(page)).toContainText('routing keys such as');
    await page.keyboard.press('2');
    await expect(panel(page).getByRole('button', { name: 'Confidence' })).toContainText('Weak');
    await expect(panel(page)).toContainText('just now, 4 times in total');
    // Rating again corrects the review instead of adding another one.
    await page.keyboard.press('1');
    await expect(panel(page)).toContainText('just now, 4 times in total');
    // Undo takes the whole review back.
    await page.getByRole('button', { name: 'Undo' }).last().click();
    await expect(panel(page)).toContainText('3 times in total');
    await page.keyboard.press('5');
    await expect(panel(page)).toContainText('just now, 4 times in total');

    await reload(page);
    await expect(panel(page).getByRole('button', { name: 'Confidence' })).toContainText('Fluent');
    await expect(panel(page).getByRole('button', { name: /Reveal answer/ })).toBeVisible();
  });

  test('hiding the answer ends the attempt, so rating again is a second review', async ({
    page,
  }) => {
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await grid(page).getByRole('link').first().click();
    await expect(panel(page)).toContainText('3 times in total');
    await page.keyboard.press('Space');
    await page.keyboard.press('2');
    await expect(panel(page)).toContainText('4 times in total');
    await panel(page).getByRole('button', { name: 'Hide' }).click();
    await page.keyboard.press('Space');
    await expect(panel(page).getByRole('button', { name: 'Weak', pressed: true })).toHaveCount(0);
    await page.keyboard.press('5');
    await expect(panel(page)).toContainText('5 times in total');
  });

  test('stepping through questions and closing the panel keeps the list as it was', async ({
    page,
  }) => {
    await page.getByLabel('Filter questions').fill('redis');
    const second = await grid(page).getByRole('row').nth(2).getByRole('link').innerText();
    await grid(page).getByRole('row').nth(1).getByRole('link').click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(panel(page).getByLabel('Question', { exact: true })).toHaveValue(second);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByLabel('Filter questions')).toHaveValue('redis');
  });

  test('a new question takes a key, the wording and Enter; then its answer can be written', async ({
    page,
  }) => {
    await grid(page).focus();
    await page.keyboard.press('q');
    await page.keyboard.type('Why does Redis use a single thread?');
    await page.keyboard.press('Enter');
    const editor = panel(page).locator('.bn-editor');
    await editor.click();
    await page.keyboard.type('Because memory is fast and the network is the bottleneck.');
    await panel(page).getByRole('button', { name: 'Topics' }).click();
    await page.getByRole('combobox', { name: 'Topics' }).fill('redis');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');

    await reload(page);
    await expect(panel(page).getByRole('button', { name: 'Topics' })).toHaveText('Redis');
    await expect(panel(page)).not.toContainText('memory is fast');
    await panel(page)
      .getByRole('button', { name: /Reveal answer/ })
      .click();
    await expect(panel(page)).toContainText('memory is fast');
  });

  test('questions and notes keep their lines, and the table shows up to five of them', async ({
    page,
  }) => {
    const heightOf = async (row: Locator) => (await row.boundingBox())!.height;
    const all = grid(page).getByRole('row');
    const usual = await heightOf(all.nth(1));

    await grid(page).focus();
    await page.keyboard.press('q');
    await page.keyboard.type('Compare two caches:');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('Redis or Valkey?');
    await page.keyboard.press('Enter');
    const title = panel(page).getByRole('textbox', { name: 'Question' });
    await expect(title).toHaveValue('Compare two caches:\nRedis or Valkey?');
    const row = all.filter({ hasText: 'Compare two caches' });
    await expect.poll(() => heightOf(row)).toBe(usual + 20);

    // In the table, what is written covers the next rows instead of moving them.
    await grid(page).focus();
    const next = all.nth(2);
    const place = await next.boundingBox();
    await page.keyboard.press('Home');
    await page.keyboard.press('F2');
    await page.keyboard.press('End');
    for (const line of ['Third', 'Fourth', 'Fifth', 'Sixth']) {
      await page.keyboard.press('Shift+Enter');
      await page.keyboard.type(line);
    }
    const field = row.getByRole('textbox', { name: 'Question' });
    expect((await field.boundingBox())!.height).toBe(100);
    expect(await next.boundingBox()).toEqual(place);
    await page.keyboard.press('Enter');
    await expect.poll(() => heightOf(row)).toBe(usual + 80);

    await row.locator('[data-column=note]').click();
    await page.keyboard.type('Persistence');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Licence');
    await page.keyboard.press('Escape');

    await reload(page);
    await expect(row.locator('[data-column=note]')).toHaveText(/^Persistence\nLicence$/, {
      useInnerText: true,
    });
    await expect(title).toHaveValue(/Valkey\?\nThird\nFourth\nFifth\nSixth$/);
    expect(await heightOf(row)).toBe(usual + 80);
    await page.getByLabel('Filter questions').fill('caches: redis or');
    await expect.poll(() => count(page)).toBe(1);
  });

  test('a question that is added to a concept belongs to the topics of the concept', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_redis-functions');
    await page.getByRole('button', { name: 'Add question' }).click();
    await page.keyboard.type('Where do functions live?');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByRole('button', { name: 'Topics' })).toHaveText('Redis');
    await expect(panel(page).getByRole('link', { name: 'Redis Functions' })).toBeVisible();
  });

  test('undo keeps a new question once its answer has been written, and says so', async ({
    page,
  }) => {
    await page.keyboard.press('q');
    await page.keyboard.type('Why is Lua atomic?');
    await page.keyboard.press('Enter');
    await panel(page).locator('.bn-editor').click();
    await page.keyboard.type('One script runs at a time.');
    await grid(page).focus();
    await page.keyboard.press('Control+z');
    await expect(page.getByText('Not undone: add question')).toBeVisible();
    await expect(page.getByText('Everything was kept')).toBeVisible();
    await expect(panel(page)).toContainText('One script runs at a time.');
    await expect(panel(page).getByLabel('Question', { exact: true })).toHaveValue(
      'Why is Lua atomic?',
    );

    await page.keyboard.press('q');
    await page.keyboard.type('Never mind');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Question', { exact: true })).toHaveValue('Never mind');
    await grid(page).focus();
    await page.keyboard.press('Control+z');
    await expect(page.getByText('Undone: add question', { exact: true })).toBeVisible();
    await expect(page.getByText('Everything was kept')).toHaveCount(0);
    await expect(grid(page).getByRole('link', { name: 'Never mind' })).toHaveCount(0);
  });

  test('properties are edited in the table, for one row or many, and can be undone', async ({
    page,
  }) => {
    await page.getByLabel('Filter questions').fill('virtual threads');
    const rows = grid(page).getByRole('row');
    await rows.nth(1).locator('[data-column=priority]').click();
    await page.getByRole('menuitem', { name: 'Low' }).click();
    await expect(rows.nth(1)).toContainText('low');

    await page.getByRole('checkbox', { name: 'Select all' }).click();
    await page
      .getByRole('toolbar', { name: 'Actions for the selection' })
      .getByRole('button', { name: 'Confidence' })
      .click();
    await page.getByRole('menuitem', { name: 'Fluent' }).click();
    await expect(rows.nth(1).getByRole('img', { name: 'Fluent' })).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(rows.nth(1).getByRole('img', { name: 'Fluent' })).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(rows.nth(1)).not.toContainText('low');
  });

  test('the status is set for one question or many, filtered, and changed while practicing', async ({
    page,
  }) => {
    await page.getByLabel('Filter questions').fill('virtual threads');
    const found = await count(page);
    expect(found).toBeGreaterThan(2);
    const status = grid(page).getByRole('row').nth(1).locator('[data-column=status]');
    await page.getByRole('checkbox', { name: 'Select all' }).click();
    await page
      .getByRole('toolbar', { name: 'Actions for the selection' })
      .getByRole('button', { name: 'Status' })
      .click();
    await page.getByRole('menuitem', { name: 'Editing' }).click();
    await expect(status).toHaveText('Editing');
    await page.getByRole('button', { name: 'Clear selection' }).click();

    await grid(page).focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('s');
    await page.getByRole('menuitem', { name: 'Learning' }).click();
    await expect(status).toHaveText('Learning');

    await page.getByLabel('Filter questions').fill('');
    await page.getByRole('button', { name: 'Filter by status' }).click();
    await page.getByRole('checkbox', { name: 'Editing' }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => count(page)).toBe(found - 1);

    // A good recall alone does not make a question solid; the user decides that.
    await page.getByRole('button', { name: 'Practice these' }).click();
    const current = page.getByRole('button', { name: 'Status' });
    await expect(page.getByText(`1 / ${found - 1}`)).toBeVisible();
    await page.keyboard.press('Space');
    await page.keyboard.press('5');
    await expect(page.getByText(`2 / ${found - 1}`)).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(current).toHaveText('Editing');
    await current.click();
    await page.getByRole('menuitem', { name: 'Solid' }).click();
    await expect(current).toHaveText('Solid');

    await reload(page);
    await expect(current).toHaveText('Solid');
    await page.goto('/questions');
    await expect.poll(() => count(page)).toBe(found - 2);
  });

  test('a filtered table is worked through with the keyboard, although every edit removes a row', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Filter by status' }).click();
    await page.getByRole('checkbox', { name: 'New' }).click();
    await page.keyboard.press('Escape');
    const links = grid(page).getByRole('row').getByRole('link');
    const titles = (await links.allTextContents()).slice(0, 5);
    const active = () =>
      grid(page).evaluate((table) => {
        const id = table.getAttribute('aria-activedescendant');
        return id && document.getElementById(id)?.querySelector('a')?.textContent;
      });
    await grid(page).focus();
    for (let presses = 0; presses < 3; presses++) await page.keyboard.press('ArrowDown');
    await expect.poll(active).toBe(titles[2]);
    for (const next of titles.slice(3)) {
      const all = await count(page);
      await page.keyboard.press('s');
      await page.getByRole('menuitem', { name: 'Learning' }).click();
      await expect.poll(() => count(page)).toBe(all - 1);
      await page.keyboard.press('ArrowDown');
      await expect.poll(active).toBe(next);
    }
  });

  test('keys that lead to another page win over those of the active row', async ({ page }) => {
    for (const [key, path] of [
      ['s', /settings/],
      ['r', /revision/],
    ] as const) {
      await page.goto('/questions');
      await grid(page).focus();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('g');
      await page.keyboard.press(key);
      await expect(page).toHaveURL(path);
    }
  });

  test('the table scrolls sideways only when its columns do not fit', async ({ page }) => {
    const hidden = () => grid(page).evaluate((table) => table.scrollWidth - table.clientWidth);
    expect(await hidden()).toBe(0);
    const last = grid(page).getByRole('columnheader').last();
    const { x, y, width } = (await last.boundingBox())!;
    await page.mouse.move(x + width - 3, y + 10);
    await page.mouse.down();
    await page.mouse.move(x + width + 100, y + 10, { steps: 4 });
    await page.mouse.up();
    await expect.poll(hidden).toBeGreaterThan(0);
  });

  test('a note is edited in the table, found by the filter, and hidden with the answer', async ({
    page,
  }) => {
    await page.getByLabel('Filter questions').fill('fan out invoices');
    const row = grid(page).getByRole('row').nth(1);
    await row.locator('[data-column=note]').click();
    await page.getByRole('textbox', { name: 'Note' }).fill('Weak: bindings');
    await page.keyboard.press('Escape');
    await expect(row).toContainText('Weak: bindings');
    await page.getByLabel('Filter questions').fill('weak bindings');
    await expect.poll(() => count(page)).toBe(1);
    await page.getByLabel('Filter questions').fill('fan out invoices');

    await row.getByRole('link').click();
    await expect(panel(page).getByRole('button', { name: /Reveal answer/ })).toBeVisible();
    const note = panel(page).getByRole('textbox', { name: 'Note' });
    await expect(note).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(note).toHaveValue('Weak: bindings');

    // Leaving at once must not lose what was typed last, nor move it to another question.
    await note.fill('Weak: routing keys');
    await page.reload();
    await expect(row).toContainText('Weak: routing keys');
    await expect(panel(page).getByRole('button', { name: /Reveal answer/ })).toBeVisible();
    await page.keyboard.press('Space');
    await note.fill('');
    await page.keyboard.press('Escape');
    await expect(row).not.toContainText('Weak');
    await page.keyboard.press('Control+z');
    await expect(note).toHaveValue('Weak: routing keys');
  });

  test('a question leads to where it comes from, also before its answer is revealed', async ({
    page,
  }) => {
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await grid(page).getByRole('link').first().click();
    await panel(page).getByRole('button', { name: 'Add link' }).click();
    await page.getByRole('textbox', { name: 'Address' }).fill('leetcode.com/problems/lru-cache');
    await page.getByRole('textbox', { name: 'Title' }).fill('LeetCode 146');
    await page.keyboard.press('Enter');
    const link = page.getByRole('link', { name: 'LeetCode 146' });
    await expect(link).toHaveAttribute('href', 'https://leetcode.com/problems/lru-cache');

    await reload(page);
    await expect(panel(page).getByRole('button', { name: /Reveal answer/ })).toBeVisible();
    await expect(link).toBeVisible();
    await page.getByRole('button', { name: 'Practice these' }).click();
    await expect(page.getByRole('button', { name: 'Reveal answer' })).toBeVisible();
    await expect(link).toBeVisible();
  });

  test('archived and deleted questions disappear and can be brought back', async ({ page }) => {
    const all = await count(page);
    const first = grid(page).getByRole('row').nth(1);
    const called = (title: string) => grid(page).getByRole('link', { name: title });
    const archived = (await first.getByRole('link').textContent())!;
    await first.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Archive' }).click();
    await expect(called(archived)).toHaveCount(0);
    const deleted = (await first.getByRole('link').textContent())!;
    await first.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect.poll(() => count(page)).toBe(all - 2);
    const message = page.getByRole('dialog').filter({ hasText: 'Deleted 1 question' });
    await message.getByRole('button', { name: 'Undo' }).click();
    await expect(called(deleted)).toBeVisible();
    await expect.poll(() => count(page)).toBe(all - 1);

    await page.getByRole('button', { name: 'Filter by archived' }).click();
    await called(archived).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Restore' }).click();
    await expect(called(archived)).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear archived filter' }).click();
    await expect(called(archived)).toBeVisible();
    await expect.poll(() => count(page)).toBe(all);
  });
});
