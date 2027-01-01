import type { Locator, Page } from '@playwright/test';

/** The editor of the concept that is open as a page. */
export const pageEditor = (page: Page) => page.getByRole('main').locator('.bn-editor');
/** The editor of the concept in the side panel. */
export const panelEditor = (page: Page) =>
  page.getByRole('complementary', { name: 'Concept' }).locator('.bn-editor');

/** Adds a paragraph at the end of the page about the rate limiter. */
export async function addParagraph(page: Page, editor: Locator, text: string): Promise<void> {
  await editor.getByText('Allows each user').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}
