import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { build } from 'vite';
import { expect, test } from './fixtures';
import { cookieNameAt } from './server';

/** Private pages of Render that remember what he ticks and writes. The roadmaps in `roadmaps` are written as ChatGPT writes them, each in another way. */

const read = (name: string) =>
  readFileSync(new URL(`roadmaps/${name}.html`, import.meta.url), 'utf8');

/** React for the page that asks a CDN for it. Here, nothing comes from the internet. */
let react: string;
test.beforeAll(async () => {
  const entry = fileURLToPath(new URL('roadmaps/react-from-a-cdn.ts', import.meta.url));
  const built = await build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry, formats: ['iife'], name: 'cdn' } },
  });
  react = (built as { output: { code: string }[] }[])[0]!.output[0]!.code;
});
const withReact = (context: BrowserContext) =>
  context.route('https://unpkg.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: route.request().url().includes('react-dom') ? react : '',
    }),
  );

async function dropFile(page: Page, name: string, html: string): Promise<void> {
  await page.evaluate(
    ([file, text]) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([text!], file!));
      document.body.dispatchEvent(
        new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }),
      );
    },
    [name, html],
  );
}
async function add(page: Page, name: string, html = read(name)): Promise<void> {
  await page.goto('/render');
  await expect(page.getByText('No pages yet')).toBeVisible();
  await dropFile(page, `${name}.html`, html);
  await expect(page.getByRole('row')).toHaveCount(2);
}
async function replace(page: Page, name: string, html: string): Promise<void> {
  await dropFile(page, `${name}.html`, html);
  await page
    .getByRole('dialog', { name: 'There is a page with this link' })
    .getByRole('button', { name: 'Replace' })
    .click();
  await expect(page.getByRole('dialog', { name: /^Replaced/ })).toBeVisible();
}

/** Opens it from HaoStudy, as he does. What goes wrong in it fails the test. */
async function open(context: BrowserContext, baseURL: string, name: string): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.goto(`${baseURL}/render#open=${name}`);
  await page.waitForURL(/^http:\/\/render\.localhost/);
  return page;
}
/** Another computer of his. */
async function onAnotherComputer(browser: Browser, context: BrowserContext, baseURL: string) {
  const other = await browser.newContext();
  const cookies = await context.cookies(baseURL);
  const session = cookies.find(({ name }) => name === cookieNameAt(baseURL))!;
  await other.addCookies([{ name: session.name, value: session.value, url: baseURL }]);
  return other;
}
/** Until the server has it. The page says nothing when everything is well. */
const untilSaved = (page: Page, act: () => Promise<unknown>): Promise<unknown> =>
  Promise.all([
    page.waitForResponse(
      (answer) => answer.ok() && Boolean(answer.request().postData()?.includes('"changes"')),
    ),
    act(),
  ]);
const ticked = (page: Page): Promise<string[]> =>
  page
    .locator('input:checked')
    .evaluateAll((boxes: HTMLInputElement[]) =>
      boxes.map((box) =>
        (box.labels![0] ?? box.parentElement!).textContent.replace(/\s+/g, ' ').trim(),
      ),
    );

interface Roadmap {
  name: string;
  about: string;
  act: (page: Page) => Promise<unknown>;
  /** What has to be there after that, each time that it is opened. */
  check: (page: Page) => Promise<unknown>;
  /** What ChatGPT gives him when he asks for more: with other numbers in it. */
  longer: (html: string) => string;
  checkLonger: (page: Page) => Promise<unknown>;
}

const swap = (html: string, ...pairs: [from: string, to: string][]): string => {
  for (const [from] of pairs) expect(html).toContain(from);
  return pairs.reduce((text, [from, to]) => text.replaceAll(from, to), html);
};

const ROADMAPS: readonly Roadmap[] = [
  {
    name: 'plain',
    about: 'check boxes and fields in the HTML, and no script',
    act: async (page) => {
      await page.getByLabel('Producers and acks').check();
      await page.getByRole('listitem').filter({ hasText: 'Rebalancing' }).getByRole('checkbox').check(); // prettier-ignore
      await page
        .getByRole('listitem')
        .filter({ hasText: 'Docker' })
        .getByRole('checkbox')
        .uncheck();
      await page.getByLabel('Very').check();
      await page.getByLabel('Hours a week').selectOption('10');
      await page.locator('#secret').fill('hunter2');
      await page.locator('#notes').fill('acks=all 🎯\nĐã hiểu');
    },
    check: async (page) => {
      const expected = ['Producers and acks', 'Rebalancing & static membership', 'Very'];
      await expect.poll(() => ticked(page)).toEqual(expected);
      await expect(page.getByLabel('Hours a week')).toHaveValue('10');
      await expect(page.locator('#notes')).toHaveValue('acks=all 🎯\nĐã hiểu');
    },
    longer: (html) =>
      swap(
        html,
        ['id="step3"', 'id="step4"'],
        ['id="step2"', 'id="step3"'],
        ['id="step1" />', 'id="step1" /> Why a log and not a queue</label>\n<label><input type="checkbox" id="step2" />'],
        ['Phase 2: In depth', 'Phase 2: Advanced Kafka'],
        ['<option value="10">', '<option value="7">7</option><option value="10">'],
        ['id="notes"', 'id="my-notes" name="notes"'],
      ), // prettier-ignore
    checkLonger: async (page) => {
      const expected = ['Producers and acks', 'Rebalancing & static membership', 'Very'];
      await expect.poll(() => ticked(page)).toEqual(expected);
      await expect(page.getByLabel('Hours a week')).toHaveValue('10');
      await expect(page.locator('#my-notes')).toHaveValue('acks=all 🎯\nĐã hiểu');
    },
  },
  {
    name: 'drawn',
    about: 'drawn by a script from a list, one week at a time, and anew with each click',
    act: async (page) => {
      await page.getByLabel('Cache-aside, TTL').check();
      await page.getByRole('button', { name: 'Tuần 2' }).click();
      await page.getByLabel('Redis Cluster').check();
      await expect(page.getByText('Hoàn thành 2/5')).toBeVisible();
      await page.getByRole('button', { name: 'Tuần 1' }).click();
    },
    check: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Cache-aside, TTL']);
      await page.getByRole('button', { name: 'Tuần 2' }).click();
      await expect.poll(() => ticked(page)).toEqual(['Redis Cluster']);
      await expect(page.getByText('Hoàn thành 2/5')).toBeVisible();
      await page.getByRole('button', { name: 'Tuần 1' }).click();
      await expect.poll(() => ticked(page)).toEqual(['Cache-aside, TTL']);
    },
    longer: (html) =>
      swap(
        html,
        ["'w1-3'", "'w1-4'"],
        ["'w1-2'", "'w1-3'"],
        ["{ id: 'w1-1'", "{ id: 'w1-1', text: 'Cài đặt Redis' },\n      { id: 'w1-2'"],
      ),
    checkLonger: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Cache-aside, TTL']);
      await page.getByRole('button', { name: 'Tuần 2' }).click();
      await expect.poll(() => ticked(page)).toEqual(['Redis Cluster']);
      await expect(page.getByText('Hoàn thành 2/6')).toBeVisible();
      await page.getByRole('button', { name: 'Tuần 1' }).click();
    },
  },
  {
    name: 'stored',
    about: 'with a localStorage of its own',
    act: async (page) => {
      await page.getByLabel('Concurrency').check();
      await page.getByLabel('Caching').check();
      await page.getByLabel('Notes').fill('CAP');
      await page.getByRole('button', { name: 'Toggle theme' }).click();
    },
    check: async (page) => {
      await expect(page.locator('#percent')).toHaveText('33%');
      expect(await ticked(page)).toEqual(['Concurrency', 'Caching']);
      await expect(page.getByLabel('Notes')).toHaveValue('CAP');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    },
    // The new version starts with a place of its own, and would know nothing any more.
    longer: (html) =>
      swap(
        html,
        ['backend-roadmap-v1', 'backend-roadmap-v2'],
        ["'Collections',", "'Generics', 'Collections',"],
      ),
    checkLonger: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Concurrency', 'Caching']);
      await expect(page.locator('#percent')).toHaveText('29%');
      await expect(page.getByLabel('Notes')).toHaveValue('CAP');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    },
  },
  {
    name: 'progress',
    about: 'with a progress bar that waits for clicks',
    act: async (page) => {
      await page.getByLabel('Pods and Deployments').check();
      await page.getByLabel('Probes').check();
    },
    check: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Pods and Deployments', 'Probes']);
      await expect(page.locator('#count')).toHaveText('2');
      await expect(page.locator('#fill')).toHaveAttribute('style', 'width: 50%;');
    },
    longer: (html) =>
      swap(
        html,
        ['<h3>Week 2</h3>', '<h3>Week 2</h3>\n<label><input type="checkbox" class="task"> Jobs</label>'],
        ['<h3>Week 1</h3>', '<h3>Week 0</h3>\n<label><input type="checkbox" class="task"> Containers</label>\n<h3>Week 1</h3>'],
      ), // prettier-ignore
    checkLonger: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Pods and Deployments', 'Probes']);
      await expect(page.locator('#count')).toHaveText('2');
    },
  },
  {
    name: 'react',
    about: 'with React from a CDN',
    act: async (page) => {
      await page.getByLabel('Transactions').check();
      await page.getByLabel('My goal').fill('Senior 🎯');
      // `selectOption` would not be something that he does himself, and only that is remembered.
      await page.getByLabel('Level').press('s');
    },
    check: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Transactions']);
      await expect(page.locator('#count')).toHaveText('1 / 3 completed');
      await expect(page.locator('#goal')).toHaveText('Goal: Senior 🎯');
      await expect(page.locator('#level')).toHaveText('senior');
    },
    longer: (html) => swap(html, ["['Spring Boot basics'", "['Java 21', 'Spring Boot basics'"]),
    checkLonger: async (page) => {
      await expect.poll(() => ticked(page)).toEqual(['Transactions']);
      await expect(page.locator('#count')).toHaveText('1 / 4 completed');
      await expect(page.locator('#goal')).toHaveText('Goal: Senior 🎯');
    },
  },
];

for (const { name, about, act, check, longer, checkLonger } of ROADMAPS) {
  test(`a roadmap remembers ${about}`, async ({ page, context, browser, baseURL, server }) => {
    await withReact(context);
    await add(page, name);
    const roadmap = await open(context, baseURL!, name);
    await act(roadmap);
    await check(roadmap);
    await expect.poll(async () => JSON.stringify(await memoryOf(server))).not.toBe('{}');
    await roadmap.waitForTimeout(1_000);
    await roadmap.reload();
    await check(roadmap);

    const other = await onAnotherComputer(browser, context, baseURL!);
    await withReact(other);
    const there = await open(other, baseURL!, name);
    await check(there);
    // Passwords are never remembered.
    expect(JSON.stringify(await memoryOf(server))).not.toContain('hunter2');
    expect(await there.locator('#secret').count()).toBe(name === 'plain' ? 1 : 0);
    if (name === 'plain') await expect(there.locator('#secret')).toHaveValue('');

    await replace(page, name, longer(read(name)));
    await roadmap.reload();
    await checkLonger(roadmap);
    // It goes on from there.
    const box = roadmap.getByRole('checkbox', { checked: false }).first();
    await untilSaved(roadmap, () => box.click());
    const now = await ticked(roadmap);
    await roadmap.reload();
    await expect.poll(() => ticked(roadmap)).toEqual(now);
    await other.close();
  });
}

async function memoryOf({
  db,
}: {
  db: { prepare: (sql: string) => { all: () => Promise<{ results: Record<string, unknown>[] }> } };
}) {
  const { results } = await db.prepare('SELECT texts FROM render_memory').all();
  return JSON.parse(String(results[0]?.texts ?? '{}')) as Record<string, string>;
}

test('a page that resets itself is empty after that, whether it keeps something itself or not', async ({
  page,
  context,
  baseURL,
}) => {
  await add(page, 'progress');
  const progress = await open(context, baseURL!, 'progress');
  const said: string[] = [];
  progress.on('dialog', (dialog) => {
    said.push(dialog.message());
    void dialog.accept();
  });
  for (const box of await progress.getByRole('checkbox').all()) await box.check();
  expect(said).toEqual(['🎉 Congratulations, you finished!']);
  await progress.waitForTimeout(1_000);
  await progress.reload();
  await expect(progress.locator('#count')).toHaveText('4');
  // Not once more each time that he opens it.
  expect(said).toHaveLength(1);
  await untilSaved(progress, () => progress.getByRole('button', { name: 'Reset' }).click());
  await progress.reload();
  await progress.waitForTimeout(500);
  expect(await ticked(progress)).toEqual([]);

  await dropFile(page, 'stored.html', read('stored'));
  await expect(page.getByRole('row')).toHaveCount(3);
  const stored = await open(context, baseURL!, 'stored');
  stored.on('dialog', (dialog) => void dialog.accept());
  await untilSaved(stored, () => stored.getByLabel('Caching').check());
  await stored.waitForTimeout(600);
  // It takes away what it has kept, and loads itself again at once.
  await Promise.all([
    stored.waitForEvent('load'),
    stored.getByRole('button', { name: 'Reset progress' }).click(),
  ]);
  await stored.waitForTimeout(500);
  expect(await ticked(stored)).toEqual([]);
  await stored.reload();
  await stored.waitForTimeout(500);
  expect(await ticked(stored)).toEqual([]);
});

test('a tab that is closed right after a click has saved it', async ({
  page,
  context,
  baseURL,
}) => {
  await add(page, 'stored');
  for (const label of ['Concurrency', 'Caching']) {
    const roadmap = await open(context, baseURL!, 'stored');
    await roadmap.getByLabel(label).check();
    await roadmap.close();
  }
  await expect
    .poll(async () => {
      const roadmap = await open(context, baseURL!, 'stored');
      const now = await ticked(roadmap);
      await roadmap.close();
      return now;
    })
    .toEqual(['Concurrency', 'Caching']);
});

test.describe('without a connection', () => {
  test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED/ });

  test('it says so quietly, tries again, and nothing is lost', async ({
    page,
    context,
    baseURL,
  }) => {
    // Nobody can look into it otherwise, and no page can.
    await context.addInitScript(() => {
      const { attachShadow } = Element.prototype;
      Element.prototype.attachShadow = function (init) {
        return attachShadow.call(this, { ...init, mode: 'open' });
      };
    });
    await add(page, 'stored');
    const roadmap = await open(context, baseURL!, 'stored');
    const notice = roadmap.getByRole('status');
    await context.setOffline(true);
    await roadmap.getByLabel('Concurrency').check();
    await expect(notice).toHaveText('Not saved yet. Trying again…');
    await expect(notice).toBeInViewport();
    // Whatever the page does with itself.
    await roadmap.evaluate(() => {
      document.head.insertAdjacentHTML(
        'beforeend',
        '<style>body, div, haostudy-notice { display: none !important; }</style>',
      );
      document.body.innerHTML = '';
    });
    await expect(notice).toBeVisible();
    await context.setOffline(false);
    await expect(notice).toHaveCount(0);
    await roadmap.reload();
    expect(await ticked(roadmap)).toEqual(['Concurrency']);
  });

  test('a page that is not his any more says that, instead of losing what he ticks in silence', async ({
    page,
    context,
    baseURL,
    server,
  }) => {
    await context.addInitScript(() => {
      const { attachShadow } = Element.prototype;
      Element.prototype.attachShadow = function (init) {
        return attachShadow.call(this, { ...init, mode: 'open' });
      };
    });
    await add(page, 'stored');
    const roadmap = await open(context, baseURL!, 'stored');
    await server.db.prepare('DELETE FROM render_passes').run();
    await roadmap.getByLabel('Caching').check();
    await expect(roadmap.getByRole('status')).toContainText('Open this page again in HaoStudy');
  });
});

test('two computers do not take away from each other what was ticked, and see it in the end', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  await add(page, 'stored');
  const other = await onAnotherComputer(browser, context, baseURL!);
  const [here, there] = [
    await open(context, baseURL!, 'stored'),
    await open(other, baseURL!, 'stored'),
  ];
  await untilSaved(there, () => there.getByLabel('Caching').check());
  // This one has been open all the time, and its page knows nothing of that.
  await here.getByLabel('Concurrency').check();
  await expect.poll(() => ticked(here), { timeout: 15_000 }).toEqual(['Concurrency', 'Caching']);
  await there.reload();
  expect(await ticked(there)).toEqual(['Concurrency', 'Caching']);
  await other.close();
});

test('a page that uses its fields again for other steps does not mix them up', async ({
  page,
  context,
  baseURL,
}) => {
  await withReact(context);
  // React keeps the elements, because each of them has only the number of its place.
  const html = `<!doctype html><title>Weeks</title>
    <script src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
    <script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
    <div id="root"></div>
    <script>
      const e = React.createElement;
      const WEEKS = [['Pods', 'Services', 'Probes'], ['Kafka basics', 'Consumer groups', 'Exactly once']];
      function App() {
        const [week, setWeek] = React.useState(0);
        const [done, setDone] = React.useState({});
        return e('main', null,
          WEEKS.map((_, i) => e('button', { key: i, onClick: () => setWeek(i) }, 'Week ' + (i + 1))),
          WEEKS[week].map((step, i) => e('label', { key: i },
            e('input', { type: 'checkbox', checked: !!done[step], onChange: () => setDone({ ...done, [step]: !done[step] }) }),
            step)));
      }
      ReactDOM.createRoot(document.getElementById('root')).render(e(App));
    </script>`;
  await add(page, 'weeks', html);
  const roadmap = await open(context, baseURL!, 'weeks');
  const show = (week: number) => roadmap.getByRole('button', { name: `Week ${week}` }).click();
  await roadmap.getByLabel('Pods').check();
  await roadmap.getByLabel('Probes').check();
  await show(2);
  await untilSaved(roadmap, () => roadmap.getByLabel('Consumer groups').check());
  await show(1);
  await roadmap.waitForTimeout(800);
  await roadmap.reload();
  for (let time = 0; time < 2; time++) {
    await expect.poll(() => ticked(roadmap)).toEqual(['Pods', 'Probes']);
    await show(2);
    await expect.poll(() => ticked(roadmap)).toEqual(['Consumer groups']);
    await show(1);
  }
});

test('notes are remembered as well when a page has made a field of an ordinary element', async ({
  page,
  context,
  baseURL,
}) => {
  const html = `<!doctype html><title>Notes</title><h2>Notes</h2>
    <div contenteditable="true" style="min-height: 40px; border: 1px solid"></div>
    <ol><li><input type="checkbox" onchange="this.parentElement.querySelector('b').textContent = this.checked ? 'Completed' : 'Open'"> <b>Open</b></li></ol>`;
  await add(page, 'notes', html);
  const notes = await open(context, baseURL!, 'notes');
  await notes.locator('div').click();
  await notes.keyboard.type('Đã học ');
  await notes.keyboard.press('Control+b');
  await notes.keyboard.type('Kafka 🎯');
  await notes.getByRole('checkbox').check();
  await notes.waitForTimeout(1_000);
  await notes.reload();
  await expect(notes.locator('div')).toHaveText('Đã học Kafka 🎯');
  await expect(notes.locator('div b')).toHaveText('Kafka 🎯');
  await expect(notes.getByRole('checkbox')).toBeChecked();
  await expect(notes.getByText('Completed')).toBeVisible();
});

/** As ChatGPT writes it when it keeps every step by its number. */
const numbered = (steps: readonly string[]) => `<!doctype html><title>Steps</title>
  <div id="list"></div><p id="count"></p>
  <script>
    const steps = ${JSON.stringify(steps)};
    const state = JSON.parse(localStorage.getItem('steps') || '{}');
    document.getElementById('list').innerHTML = steps.map((step, i) =>
      '<div><input type="checkbox" id="step' + (i + 1) + '"> <label for="step' + (i + 1) + '">' + step + '</label></div>').join('');
    const update = () => (document.getElementById('count').textContent = document.querySelectorAll(':checked').length + ' done');
    for (const box of document.querySelectorAll('input')) {
      box.checked = !!state[box.id];
      box.addEventListener('change', () => {
        state[box.id] = box.checked;
        localStorage.setItem('steps', JSON.stringify(state));
        update();
      });
    }
    update();
  </script>`;

test('a longer version that counts its steps anew has the ticks where he has set them', async ({
  page,
  context,
  baseURL,
}) => {
  await add(page, 'steps', numbered(['Pods', 'Services', 'Probes', 'Jobs']));
  const roadmap = await open(context, baseURL!, 'steps');
  await roadmap.getByLabel('Pods').check();
  await untilSaved(roadmap, () => roadmap.getByLabel('Probes').check());
  await roadmap.waitForTimeout(500);
  await replace(page, 'steps', numbered(['Containers', 'Pods', 'Namespaces', 'Services', 'Probes', 'Jobs'])); // prettier-ignore
  for (let time = 0; time < 2; time++) {
    await roadmap.reload();
    await expect.poll(() => ticked(roadmap)).toEqual(['Pods', 'Probes']);
    await expect(roadmap.getByText('2 done')).toBeVisible();
    await roadmap.waitForTimeout(700);
  }
  // From now on, that is what the page itself has kept.
  await untilSaved(roadmap, () => roadmap.getByLabel('Pods').uncheck());
  await roadmap.reload();
  await roadmap.waitForTimeout(700);
  expect(await ticked(roadmap)).toEqual(['Probes']);
});

test('a tab that was open for long takes nothing away when he clicks there once and closes it', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const steps = ['Pods', 'Services', 'Probes'];
  await add(page, 'steps', numbered(steps));
  const other = await onAnotherComputer(browser, context, baseURL!);
  const old = await open(context, baseURL!, 'steps');
  const fresh = await open(other, baseURL!, 'steps');
  await untilSaved(fresh, () => fresh.getByLabel('Services').check());
  await old.getByLabel('Pods').check();
  await old.close();
  await expect
    .poll(async () => {
      await fresh.reload();
      await fresh.waitForTimeout(700);
      return ticked(fresh);
    })
    .toEqual(['Pods', 'Services']);
  await other.close();
});

test('a choice that loads the page again is not filled in for ever', async ({
  page,
  context,
  baseURL,
}) => {
  const html = `<!doctype html><title>Languages</title>
    <label>Language <select onchange="location.reload()"><option>English</option><option>Tiếng Việt</option></select></label>
    <label><input type="checkbox"> Pods</label>`;
  await add(page, 'languages', html);
  const roadmap = await open(context, baseURL!, 'languages');
  let loads = 0;
  roadmap.on('load', () => loads++);
  await roadmap.getByRole('checkbox').check();
  await roadmap.waitForTimeout(600);
  await roadmap
    .getByLabel('Language')
    .selectOption('Tiếng Việt')
    .catch(() => {});
  await roadmap.waitForTimeout(6_000);
  expect(loads).toBeLessThan(10);
  const before = loads;
  await roadmap.waitForTimeout(3_000);
  expect(loads).toBe(before);
});

test('a page that keeps only its points does not count them twice, and loading it often hides no tick', async ({
  page,
  context,
  baseURL,
}) => {
  await add(
    page,
    'points',
    `<!doctype html><title>Points</title><h2>XP <b id="xp"></b></h2><div id="list"></div><script>
      const steps = ['Streams', 'Generics', 'Records'].map((text) => ({ text, done: false }));
      let xp = Number(localStorage.getItem('xp') || 0);
      function draw() {
        document.getElementById('xp').textContent = xp;
        document.getElementById('list').innerHTML = steps.map((step, index) =>
          '<label><input type="checkbox" ' + (step.done ? 'checked' : '') + ' onchange="toggle(' + index + ')"> ' + step.text + '</label>').join('');
      }
      function toggle(index) {
        steps[index].done = !steps[index].done;
        xp += steps[index].done ? 10 : -10;
        localStorage.setItem('xp', xp);
        draw();
      }
      draw();
    </script>`,
  );
  const points = await open(context, baseURL!, 'points');
  await untilSaved(points, async () => {
    await points.getByLabel('Streams').check();
    await points.getByLabel('Generics').check();
  });
  await expect(points.locator('#xp')).toHaveText('20');
  // Only now, the page shows that it counts them again. So it begins anew once.
  await Promise.all([
    points
      .waitForRequest((request) => request.isNavigationRequest())
      .then(() => points.waitForRequest((request) => request.isNavigationRequest())),
    points.reload(),
  ]);
  for (let count = 0; count < 6; count++) {
    await expect(points.locator('#xp')).toHaveText('20');
    await expect.poll(() => ticked(points)).toEqual(['Streams', 'Generics']);
    await points.reload();
  }
  await expect.poll(() => ticked(points)).toEqual(['Streams', 'Generics']);
  await untilSaved(points, () => points.getByLabel('Records').check());
  await points.reload();
  await expect.poll(() => ticked(points)).toEqual(['Streams', 'Generics', 'Records']);
  await expect(points.locator('#xp')).toHaveText('30');
});

test('“Check all” in a long roadmap takes no time', async ({ page, context, baseURL }) => {
  await add(
    page,
    'long',
    `<!doctype html><title>Long</title><button onclick="checkAll()">Check all</button><div id="list"></div><script>
      const kept = JSON.parse(localStorage.getItem('steps') || '{}');
      const save = () => localStorage.setItem('steps', JSON.stringify(kept));
      for (let step = 1; step <= 1500; step++) {
        const label = document.createElement('label');
        label.innerHTML = '<input type="checkbox"> Step ' + step;
        const box = label.firstChild;
        box.checked = !!kept[step];
        box.onchange = () => { kept[step] = box.checked; save(); };
        document.getElementById('list').append(label);
      }
      function checkAll() {
        document.querySelectorAll('input').forEach((box, index) => { box.checked = kept[index + 1] = true; });
        save();
      }
    </script>`,
  );
  const long = await open(context, baseURL!, 'long');
  const busy = (act: () => Promise<unknown>) =>
    long
      .evaluate(() => performance.now())
      .then(async (start) => {
        await act();
        // Everything that comes after a click has had its turn by then.
        await long.waitForTimeout(1_700);
        return (await long.evaluate(() => performance.now())) - start;
      });
  expect(await busy(() => long.getByRole('button').click())).toBeLessThan(3_500);
  expect(await long.locator('input:checked').count()).toBe(1_500);
  expect(await busy(() => long.getByLabel('Step 700', { exact: true }).click())).toBeLessThan(
    5_000,
  );
  await long.reload();
  await expect.poll(() => long.locator('input:checked').count()).toBe(1_499);
});

test('a page with a clock does not save every second', async ({ page, context, baseURL }) => {
  const html = `<!doctype html><title>Clock</title><p id="time"></p><label><input type="checkbox"> Pods</label>
    <script>let seconds = Number(localStorage.seconds ?? 0);
    setInterval(() => { localStorage.seconds = ++seconds; time.textContent = seconds; }, 300);</script>`;
  await add(page, 'clock', html);
  const roadmap = await open(context, baseURL!, 'clock');
  let saves = 0;
  roadmap.on('request', (request) => {
    if (request.postData()?.includes('"changes"')) saves++;
  });
  await roadmap.waitForTimeout(6_000);
  expect(saves).toBeLessThan(2);
  // What he does himself is saved at once, and the clock along with it.
  await untilSaved(roadmap, () => roadmap.getByRole('checkbox').check());
  await roadmap.reload();
  await expect(roadmap.getByRole('checkbox')).toBeChecked();
  await expect.poll(async () => Number(await roadmap.locator('#time').textContent())).toBeGreaterThan(10); // prettier-ignore
});

test('a page can have names of its own for everything, and ask before it is closed, and long notes are saved', async ({
  page,
  context,
  baseURL,
}) => {
  const html = `<!doctype html><title>Names</title>
    <label>Notes <textarea></textarea></label><label><input type="checkbox"> Pods</label>
    <script>const Text = 1, Map = 2, Element = 3; class Storage {} ; const fetch = null, setTimeout = null;
    window.onbeforeunload = () => 'Really?';</script>`;
  await add(page, 'names', html);
  const notes = await open(context, baseURL!, 'names');
  notes.on('dialog', (dialog) => void dialog.accept());
  const long = 'Đồng bộ dữ liệu 🎯 giữa các phân vùng. '.repeat(1_500);
  await notes.getByRole('checkbox').check();
  await untilSaved(notes, () => notes.getByLabel('Notes').fill(long));
  await notes.waitForTimeout(1_000);
  await notes.reload();
  await expect(notes.getByLabel('Notes')).toHaveValue(long);
  await expect(notes.getByRole('checkbox')).toBeChecked();
});
