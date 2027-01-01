import type { Locator, Page } from '@playwright/test';
import { pageEditor, panelEditor } from './editors';
import { centerOf, drag, expect, newConcept, reload, test, visit } from './fixtures';

const handleOf = async (page: Page, line: Locator) => {
  await line.hover();
  return centerOf(page.locator('.bn-side-menu [draggable="true"]'));
};
const inLine = async (line: Locator, { x = 60, y = 4 } = {}) => {
  const box = (await line.boundingBox())!;
  return { x: box.x + x, y: box.y + box.height - y };
};

test('he puts things beside each other, changes that with the mouse, and takes every step back', async ({
  page,
}) => {
  await visit(page, '/tech');
  await newConcept(page, 'Beside each other');
  const besideTable = page.url();
  const id = new URL(besideTable).searchParams.get('peek')!.split(':')[1]!;
  await visit(page, `/tech/concepts/${id}`);
  const editor = pageEditor(page);
  const columns = editor.locator('.bn-block-column');
  const line = (text: string) => editor.locator('.bn-block-content').filter({ hasText: text });

  await editor.click();
  await page.keyboard.type('Ưu và nhược điểm');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/column');
  await expect(page.getByRole('option', { name: /^\d columns/ })).toHaveCount(2);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Nhanh 🚀');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Rẻ');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('Khó');
  await expect(columns).toHaveText([/Nhanh 🚀Rẻ/, /Khó/]);
  await reload(page);
  await expect(columns).toHaveText([/Nhanh 🚀Rẻ/, /Khó/]);

  await test.step('a border that is dragged goes back in one step', async () => {
    const width = async () => Math.round((await columns.first().boundingBox())!.width);
    const before = await width();
    const box = (await columns.first().boundingBox())!;
    const border = { x: box.x + box.width - 1, y: box.y + 10 };
    await drag(page, border, { ...border, x: border.x + 120 });
    await expect.poll(width).toBeGreaterThan(before + 100);
    await page.keyboard.press('Control+z');
    await expect.poll(width).toBe(before);
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(width).toBeGreaterThan(before + 100);
  });

  await test.step('a line that is dragged straight up is only moved, and into a column it is in it', async () => {
    const handle = await handleOf(page, line('Rẻ'));
    await drag(page, handle, { x: handle.x, y: (await centerOf(line('Ưu'))).y });
    await expect(columns).toHaveText([/^Nhanh 🚀$/, /^Khó$/]);
    await expect(editor.locator('.bn-block-content').first()).toHaveText('Rẻ');
    await drag(page, await handleOf(page, line('Rẻ')), await inLine(line('Khó')));
    await expect(columns).toHaveText([/^Nhanh 🚀$/, /^KhóRẻ$/]);
  });

  await test.step('beside a column it makes another one', async () => {
    const edge = (await line('Khó').boundingBox())!;
    await drag(page, await handleOf(page, line('Ưu')), {
      x: edge.x + edge.width - 5,
      y: edge.y + edge.height / 2,
    });
    await expect(columns).toHaveText([/^Nhanh 🚀$/, /^KhóRẻ$/, /^Ưu và nhược điểm$/]);
  });

  await test.step('where there is no room they stand below each other', async () => {
    await visit(page, besideTable);
    const boxes = panelEditor(page).locator('.bn-block-column');
    await expect(boxes).toHaveCount(3);
    const [first, second] = [await boxes.nth(0).boundingBox(), await boxes.nth(1).boundingBox()];
    expect(second!.x).toBe(first!.x);
    expect(second!.y).toBeGreaterThan(first!.y);
    await page.goBack();
  });

  await test.step('what stands alone is no column any more', async () => {
    await expect(columns).toHaveCount(3);
    for (const text of ['Nhanh', 'Ưu']) {
      await line(text).click();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Backspace');
    }
    await expect(columns).toHaveCount(0);
    await expect(editor).toHaveText(/KhóRẻ/);
    await reload(page);
    await expect(editor).toHaveText(/KhóRẻ/);
    await expect(columns).toHaveCount(0);
  });
});
