import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { cookieNameAt, startTestServer, type Dataset, type TestServer } from './server.ts';

interface TestFixtures {
  /** Errors in the console of the browser that belong to the test. */
  allowErrors: RegExp | null;
  failOnErrors: void;
  /** What the server has at first: the demo content and a signed-in browser, or nothing, not even a password. */
  startWith: 'demo' | 'nothing';
}

/**
 * Every test starts with a fresh browser profile, and with fresh demo content on a server that no other test uses.
 * A test fails when the page logs an error, unless it opts out with `allowErrors`. That includes everything that the
 * security policy of the page forbids (`public/_headers`). It also fails when the page asks a server on the internet.
 */
export const test = base.extend<TestFixtures, { dataset: Dataset; server: TestServer }>({
  /** What "demo" means for the server of a whole file. */
  dataset: ['demo', { option: true, scope: 'worker' }],
  server: [
    async ({ dataset }, provide) => {
      const server = await startTestServer(dataset);
      await provide(server);
      await server.stop();
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  startWith: ['demo', { option: true }],
  baseURL: async ({ server }, provide) => provide(server.url),
  context: async ({ context, server, startWith, baseURL }, provide) => {
    if (startWith === 'demo') {
      const value = await server.reset();
      await context.addCookies([{ name: cookieNameAt(baseURL!), value, url: baseURL! }]);
    } else await server.clear();
    await provide(context);
  },
  allowErrors: [null, { option: true }],
  failOnErrors: [
    async ({ page, allowErrors, baseURL }, use) => {
      const errors: string[] = [];
      // The browser reports every answer of a server that is no success. These two are part of normal life: something
      // does not exist, or somebody else has saved in the meantime.
      const isNormal = /the server responded with a status of (404|409)/;
      const record = (text: string) => {
        if (!isNormal.test(text) && !allowErrors?.test(text)) errors.push(text);
      };
      page.on('pageerror', (error) => record(String(error.stack ?? error)));
      page.on('console', (message) => {
        if (message.type() === 'error') record(message.text());
      });
      // The policy cannot forbid this, because the user may link images from anywhere. Tests do that with "example".
      page.on('request', (request) => {
        const { protocol, origin, hostname } = new URL(request.url());
        const isElsewhere = protocol.startsWith('http') && origin !== new URL(baseURL!).origin;
        if (isElsewhere && !hostname.endsWith('.example')) record(`Asked ${request.url()}`);
      });
      await use();
      expect(errors, 'errors in the browser console').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** The concept that is open beside a table. */
export const panel = (page: Page): Locator => page.getByRole('complementary', { name: 'Concept' });

/** Makes one with its key, as he does. It opens beside the table. */
export async function newConcept(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Idea' }).click();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(panel(page).getByLabel('Name')).toHaveText(name);
}

export const sidebar = (page: Page): Locator => page.getByRole('navigation', { name: 'Main' });

/** For what begins with a key. Keys do nothing before the app has started. */
export async function visit(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(sidebar(page)).toBeVisible();
}

/** The app saves in the background, and at once with this shortcut. Waits until the server has everything. */
export async function waitUntilSaved(page: Page): Promise<void> {
  await page.keyboard.press('Control+s');
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'saved');
}

export async function reload(page: Page): Promise<void> {
  await waitUntilSaved(page);
  await page.reload();
}

export async function centerOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element is not visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Where a node is on the board itself, independent of zoom and scrolling. */
export const positionOnBoard = (locator: Locator): Promise<string> =>
  locator.evaluate((element) => element.closest<HTMLElement>('.react-flow__node')!.style.transform);

/** Drags in several steps, like a hand does. */
export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

/** A spot of the canvas without nodes. */
export async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
  const canvas = await page.locator('.react-flow').boundingBox();
  if (!canvas) throw new Error('There is no canvas');
  return { x: canvas.x + canvas.width * 0.55, y: canvas.y + canvas.height - 40 };
}

/** The button that says in which workspace the page is, and opens the others. */
export const workspaceButton = (page: Page): Locator =>
  page.getByRole('button', { name: /^Workspace: / });

/** The link to a workspace, in the menu that this opens. */
export async function workspaceLink(
  page: Page,
  name: 'Tech' | 'Life' | 'Render',
): Promise<Locator> {
  await workspaceButton(page).click();
  return page.getByRole('group', { name: 'Workspaces' }).getByRole('link', { name });
}
