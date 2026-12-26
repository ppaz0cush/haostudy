import type { Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const outline = (page: Page) => page.getByRole('navigation', { name: 'Fundamentals' });

/** The usual way to revise: choose a topic, read its basics, then practice its questions. */
test.describe('revision', () => {
  test('fundamentals are read as one text and can be reordered and assessed', async ({ page }) => {
    await page.goto('/revision');
    await page.getByRole('region', { name: 'Topics' }).getByRole('link', { name: 'Kafka' }).click();
    const sections = page.getByRole('article').getByRole('region');
    await expect(sections.first()).toContainText('Designing a topic');
    const [first, second] = await outline(page).getByRole('listitem').allInnerTexts();

    await outline(page).getByRole('button', { name: first! }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Move down' }).click();
    await expect(sections.first()).toHaveAccessibleName(second!);
    await sections.first().getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Editing' }).click();

    await reload(page);
    await expect(sections.first()).toHaveAccessibleName(second!);
    await expect(sections.first().getByRole('button', { name: 'Status' })).toHaveText('Editing');
  });

  test('a practice session hides answers, records recall and survives a reload', async ({
    page,
  }) => {
    await page.goto('/topics/top_kafka');
    await page.getByRole('button', { name: 'Practice' }).click();
    await page.getByRole('radio', { name: /Everything/ }).click();
    // The arrow keys choose, and Tab goes on to the next choice.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('radio', { name: 'Weakest first' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('radio', { name: '20' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('radio', { name: '10' })).toBeChecked();
    await page.getByRole('button', { name: 'Practice 10 questions' }).click();

    await expect(page.getByText('1 / 10')).toBeVisible();
    const answer = page.getByRole('region', { name: 'Answer' });
    await expect(answer).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(answer).toBeVisible();
    await page.keyboard.press('2');
    await expect(page.getByText('2 / 10')).toBeVisible();
    await expect(answer).toHaveCount(0);

    // Going back shows the rating, and rating again corrects it, however long ago that was.
    await page.clock.setFixedTime(Date.now() + 10 * 60_000);
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('button', { name: 'Weak', pressed: true })).toBeVisible();
    await page.keyboard.press('4');
    await expect(page.getByText('2 / 10')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('button', { name: 'Good', pressed: true })).toBeVisible();
    await expect(page.getByText('10m ago')).toBeVisible();
    await page.keyboard.press('s');
    await expect(page.getByText('2 / 10')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('s');
    await expect(page.getByText('3 / 10')).toBeVisible();

    await reload(page);
    await expect(page.getByText('3 / 10')).toBeVisible();
    await page.getByRole('button', { name: /Leave/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    for (let position = 3; position <= 10; position++) {
      await expect(page.getByText(`${position} / 10`)).toBeVisible();
      await page.getByRole('button', { name: 'Reveal answer' }).click();
      await page.getByRole('button', { name: position === 5 ? 'Weak' : 'Fluent' }).click();
    }
    await expect(page.getByRole('heading', { name: 'Session finished' })).toBeVisible();
    await expect(page.getByText('9 questions rated, 1 skipped')).toBeVisible();
    // What was skipped, and what is still weak.
    await page.getByRole('button', { name: 'Practice 2 again' }).click();
    await expect(page.getByText('1 / 2')).toBeVisible();
  });

  test('a session goes on in another tab where it is', async ({ page, context }) => {
    const start = async (words: string) => {
      await page.goto('/questions');
      await page.getByLabel('Filter questions').fill(words);
      await page.getByRole('button', { name: 'Practice these' }).click();
    };
    const rate = async (tab: Page) => {
      await tab.bringToFront();
      await tab.getByRole('button', { name: 'Reveal answer' }).click();
      await tab.getByRole('button', { name: 'Good' }).click();
    };
    await start('kafka');
    await expect(page.getByText(/^1 \/ /)).toBeVisible();
    const second = await context.newPage();
    await second.goto('/revision/practice');
    await expect(second.getByText(/^1 \/ /)).toBeVisible();

    await rate(page);
    await expect(second.getByText(/^2 \/ /)).toBeVisible();
    await rate(second);
    await expect(page.getByText(/^3 \/ /)).toBeVisible();
    await second.getByRole('button', { name: 'Back' }).click();
    await second.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('button', { name: 'Good', pressed: true })).toBeVisible();

    // The answer of the new first question must not be there at once.
    await expect(second.getByRole('region', { name: 'Answer' })).toBeVisible();
    await page.bringToFront();
    await start('redis');
    await expect(second.getByRole('heading', { level: 1 })).toHaveText(
      await page.getByRole('heading', { level: 1 }).innerText(),
    );
    await expect(second.getByRole('button', { name: 'Reveal answer' })).toBeVisible();
    await second.close();
  });

  test('a session from a table asks in the order of the table', async ({ page }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('kafka');
    const table = page.getByRole('grid', { name: 'Questions' });
    await table.getByRole('columnheader', { name: 'Question' }).click();
    const links = table.getByRole('row').getByRole('link');
    await expect(links.nth(2)).toBeVisible();
    const titles = (await links.allInnerTexts()).slice(0, 3);
    expect(titles).toEqual(titles.toSorted((a, b) => a.localeCompare(b)));

    await page.getByRole('button', { name: 'Practice these' }).click();
    for (const title of titles) {
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.keyboard.press('s');
    }
  });

  test('the result follows a rating that is undone', async ({ page }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await page.getByRole('button', { name: 'Practice these' }).click();
    await expect(page.getByText('1 / 1')).toBeVisible();
    await page.keyboard.press('Space');
    await page.keyboard.press('4');
    await expect(page.getByText('1 question rated')).toBeVisible();
    await expect(page.getByRole('button', { name: /again/ })).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(page.getByText('0 questions rated, 1 skipped')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Practice 1 again' })).toBeVisible();
    await page.keyboard.press('Control+Shift+z');
    await expect(page.getByText('1 question rated')).toBeVisible();
    await expect(page.getByRole('button', { name: /again/ })).toHaveCount(0);
  });

  test('whoever starts to type writes his attempt, and an empty field leaves the keys to the page', async ({
    page,
  }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('kafka');
    await page.getByRole('button', { name: 'Practice these' }).click();
    const attempt = page.getByRole('textbox', { name: 'Your attempt' });
    const reveal = page.getByRole('button', { name: 'Reveal answer' });
    const skip = page.getByRole('button', { name: 'Skip' });
    await expect(attempt).toBeFocused();
    await expect(skip).toHaveText('SkipEsc S');

    const words = 'Users: seats are unique, so check, quick. g k g q c 1 5';
    await page.keyboard.type(words);
    await expect(attempt).toHaveValue(words);
    await expect(page.getByText(/^1 \/ /)).toBeVisible();
    await expect(reveal).toHaveText('Reveal answerCtrl Enter');
    await page.keyboard.press('Escape');
    await expect(skip).toHaveText('SkipS');
    await expect(reveal).toHaveText('Reveal answerSpace');
    await attempt.focus();
    await page.keyboard.press('Control+Enter');
    await expect(page.getByRole('region', { name: 'Your attempt' })).toContainText(words);

    // The number does not end up in the field of the next question, where a mistake can be corrected at once.
    await page.keyboard.press('2');
    await expect(page.getByText(/^2 \/ /)).toBeVisible();
    await expect(attempt).toBeFocused();
    await expect(attempt).toHaveValue('');
    await page.keyboard.press('Control+z');
    await expect(page.getByText('Undone: rate recall')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByText(/^1 \/ /)).toBeVisible();
    await page.keyboard.press('4');
    await page.keyboard.press('Space');
    await expect(page.getByRole('region', { name: 'Answer' })).toBeVisible();
    await page.keyboard.press('4');
    await expect(page.getByText(/^3 \/ /)).toBeVisible();
  });

  test('nothing but the question is shown before the answer', async ({ page }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await page.getByRole('button', { name: 'Practice these' }).click();
    const main = page.getByRole('main');
    const question = main.getByRole('heading', { level: 2 });
    const facts = [
      main.getByRole('link', { name: 'RabbitMQ' }),
      main.getByRole('button', { name: 'Priority' }),
      main.getByRole('button', { name: 'Status' }),
      main.getByRole('img', { name: /Weak|Partial|Good|Fluent|Blank|Not rated/ }).first(),
    ];
    await expect(question).toBeVisible();
    for (const fact of facts) await expect(fact).toHaveCount(0);
    const before = await question.boundingBox();
    await page.keyboard.press('Space');
    for (const fact of facts) await expect(fact).toBeVisible();
    // It stays where it is.
    expect(await question.boundingBox()).toEqual(before);
  });

  test('the attempt stays visible next to the answer', async ({ page }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await page.getByRole('button', { name: 'Practice these' }).click();
    await page.getByLabel('Your attempt').fill('topic exchange, one queue per service');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByRole('region', { name: 'Your attempt' })).toContainText('one queue');
    await page.getByRole('link', { name: 'Topic Exchange' }).click();
    await expect(page.getByRole('complementary', { name: 'Concept' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your attempt' })).toBeVisible();
  });

  test('the attempt is still there after leaving the page, until the question is rated', async ({
    page,
  }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('redis');
    await page.getByRole('button', { name: 'Practice these' }).click();
    const attempt = page.getByLabel('Your attempt');
    await attempt.fill('It keeps everything in memory');
    // As when an assistant opens a page while the user is in the terminal.
    await page.getByRole('link', { name: 'Boards', exact: true }).click();
    await expect(page).toHaveURL(/\/boards/);
    await page.goBack();
    await expect(attempt).toHaveValue('It keeps everything in memory');
    await page.reload();
    await expect(attempt).toHaveValue('It keeps everything in memory');
    await page.getByRole('button', { name: 'Reveal answer' }).click();
    await expect(page.getByRole('region', { name: 'Your attempt' })).toContainText('in memory');
    await page.getByRole('button', { name: 'Good' }).click();
    await expect(attempt).toHaveValue('');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('region', { name: 'Your attempt' })).toHaveCount(0);
  });

  test('a note is written after revealing and shown again next time', async ({ page }) => {
    await page.goto('/questions');
    await page.getByLabel('Filter questions').fill('fan out invoices');
    await page.getByRole('button', { name: 'Practice these' }).click();
    const note = page.getByRole('textbox', { name: 'Note' });
    await expect(page.getByRole('button', { name: 'Reveal answer' })).toBeVisible();
    await expect(note).toHaveCount(0);
    await page.keyboard.press('Space');
    await note.click();
    // Digits belong to the note while it is written, and rate again after leaving it.
    await page.keyboard.type('Forgot 2 things:');
    await page.keyboard.press('Enter');
    await page.keyboard.type('queue per service');
    await page.keyboard.press('Escape');
    await page.keyboard.press('2');
    await expect(page.getByRole('heading', { name: 'Session finished' })).toBeVisible();

    await reload(page);
    await page.getByRole('button', { name: 'Practice 1 again' }).click();
    await page.keyboard.press('Space');
    await expect(note).toHaveValue('Forgot 2 things:\nqueue per service');
  });

  test('a topic shows its own questions, concepts and boards', async ({ page }) => {
    await page.goto('/topics/top_rabbitmq/questions');
    const questions = page.getByRole('grid', { name: 'Questions' });
    await expect(questions).toBeVisible();
    expect(Number(await questions.getAttribute('aria-rowcount'))).toBeLessThan(60);
    await page.getByRole('tab', { name: /Boards/ }).click();
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
    await page.getByRole('tab', { name: /Concepts/ }).click();
    await expect(page.getByRole('grid', { name: 'Concepts' })).toContainText('Topic Exchange');
  });

  test('a topic without a board offers one made of its concepts', async ({ page }) => {
    await page.goto('/topics/top_testing/graph');
    await page.getByRole('button', { name: /Create one with its \d+ concepts/ }).click();
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
    expect(await page.locator('.react-flow__node').count()).toBeGreaterThan(10);
  });
});
