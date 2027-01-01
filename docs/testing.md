# Testing

| Command                          | Runs                                                                                                  | Takes |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ----- |
| `npm run check:quick`            | types, lint, format, module boundaries. At each commit                                                | 10 s  |
| `npm run check`                  | types, lint, format, module boundaries, unused code, all unit tests except those of the tools         | 40 s  |
| `npm run test:e2e`               | every critical scenario in a real browser, with a real server                                         | 2 min |
| `npm run test:perf`              | the performance targets below, and what requests cost                                                 | 5 min |
| `npm run specs`                  | the format of the functional specs                                                                    | 5 s   |
| `npx vitest run <path>`          | unit tests of one module                                                                              | 1 s   |
| `npx vitest run --project tools` | the tools, with databases and backups in temporary folders. Not part of `check`, but GitHub runs them | 90 s  |

The times are those of a computer with nothing else to do. On a busy one, `check` takes about three minutes with four workers, and the scenarios ten with two.

**When what runs,** decided by the user on 2027-01-02, because agents spent much of their time waiting for tests:

- While working: only the tests of the part that changed (below). Who changes saving, undo, several tabs or the database runs those of `src/data`, `src/domain` and `server/records` as well before he is finished.
- At each commit: `npm run check:quick`, a few seconds, by itself (`.githooks`, switched on by `npm install`). It looks at the files as they are, not only at what is part of the commit. When nothing but Markdown has changed, only what reads documents is checked (`check:docs`): a new test of that kind has to be named there. Git does not ask
  it for commits that `rebase`, `cherry-pick` and `revert` make.
- After a push: everything except `test:perf`, at GitHub. Nothing comes to `main` before that has passed. `test:perf` never runs by itself.

**Do not wait twice.** After a push, GitHub runs everything except `test:perf`, on six computers at once. Before pushing, run what belongs to the change (below);
running all scenarios here as well only repeats that. When a branch has passed and comes to `main` with exactly the same files, the
"Check" of `main` takes over the result in less than a minute (`tools/release/already-checked.ts`). So bring the newest `main` into the branch
before its last push. When the files differ, or the result is older than a day, everything runs. "Re-run all jobs" always runs everything.
Several pull requests can wait at the same time when each branch begins with the one before: after one is merged, bring `main` into the next, and its files are those that have passed.

## Which tests belong to what

Those in the second column notice most mistakes in a part, within seconds to a minute.

| Changed                                                                                                           | Run                                                                                                                                                                     | A new test belongs                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/domain`                                                                                                      | `npx vitest run src/domain`                                                                                                                                             | next to the file                                                                                                       |
| Entities, `src/contract`, `server/migrations`, `server/records`                                                   | `npx vitest run src/contract server/records tests/build/migrations`, then `--project tools`                                                                             | [database.md](database.md#what-has-to-be-true-after-a-change)                                                          |
| `src/data`                                                                                                        | `npx vitest run src/data`, many [random histories](../src/data/simulation/README.md), `persistence.spec`, `accidents.spec`, `documents-in-several-places.spec`          | next to the file, with `openApp` from `testing-tabs.ts`, which opens several tabs and computers                        |
| `server`                                                                                                          | `npx vitest run --project server`; for the API also `programs.spec`                                                                                                     | next to the file, with the helpers in `server/testing`                                                                 |
| `server/ai`, `server/connect`, `server/activity`                                                                  | `npx vitest run --project server server/ai server/connect server/activity`, `connect.spec`, `ai-activity.spec`, `ai-organizing.spec`                                    | next to the file                                                                                                       |
| Addresses: `src/domain/spaces.ts`, `src/navigation/address.ts`, `old-addresses.ts`, `server/workspaces/spaces.ts` | `npx vitest run spaces address links server/workspaces`, `tech-and-life.spec`, `addresses.spec`                                                                         | `server/workspaces/spaces.test.ts`, `tests/e2e/addresses.spec.ts`                                                      |
| What strangers can see: `server/public`, `src/app/reader`, every `reader.ts`, `src/data/sharing.ts`               | `npx vitest run server/public sharing`, `sharing.spec`, and `documents.spec`, `drawings.spec`, `mindmaps.spec`, `notes.spec` for what the app shows with the same parts | `server/public/concept/allowed.test.ts` for what must not get out, `tests/e2e/sharing.spec.ts` for what a visitor sees |
| Private pages that remember: `src/page-script`, `src/domain/remembered.ts`, `server/render/memory.ts`             | `npx vitest run page-script remembered render`, `remembering.spec`                                                                                                      | `tests/e2e/remembering.spec.ts`, with a page in `tests/e2e/roadmaps`                                                   |
| Render: `server/render`, `src/features/render`, `src/data/render.ts`                                              | `npx vitest run render`, `render.spec`                                                                                                                                  | next to the file; what a stranger or a hostile page gets: `tests/e2e/render.spec.ts`                                   |
| `src/features/<name>`                                                                                             | `npx vitest run src/features/<name>`, `<name>.spec`, or the one below                                                                                                   | `tests/e2e/<name>.spec.ts`                                                                                             |
| `src/shared`, `src/app`, `src/navigation`                                                                         | their unit tests, then all scenarios                                                                                                                                    | `tests/e2e/workspace.spec.ts`, or next to the file                                                                     |
| `tools`                                                                                                           | `npx vitest run --project tools`                                                                                                                                        | `tests/tools`                                                                                                          |

`<name>.spec` stands for `npx playwright test --project=e2e <name>.spec`, which takes several names. Features without a file of that name: `tables` is partly in `column-widths.spec`, `graph-canvas` in
`exploration.spec`, and the account in `ai-access.spec`. Documents are also in `columns.spec`, `drawings.spec` and `documents-in-several-places.spec`.
The groups of unit tests (`unit`, `dom`, `server`,
`tools`) are defined in `vite.config.ts`.

## When something fails

- **A scenario fails.** `test-results/<scenario>/error-context.md` has the message and what was on the page, and there is a screenshot beside it.
- **Everything is slow, and different tests fail each time** with "Timeout starting cloudflare-pool runner", "Test timed out" or a page that
  still says "Opening your workspace…": the computer has too much to do. Tests take a worker for every processor, which is too much when
  several agents work at once. Give each of them a few: `export VITEST_MAX_WORKERS=4 E2E_WORKERS=2`.
- **A test fails now and then,** or only at GitHub, where the computers are slower: that is a mistake in the test or in the app. Find it. A longer
  wait or a second attempt only hides it. Twice it was the app: Enter came before the list in Ctrl+K, and a click was forgotten in the moment in which an image was stored. `gh run download <run>` brings the
  recording, with every step and request in it (`npx playwright show-trace`).
- **An empty page in `npm run dev`** with "504 Outdated Optimize Dep" means that a library is imported for the first time. Start it again.
- **The copy for development refuses the password:** its data have another one. Stop it and delete `.wrangler/state` and `.wrangler/copies`, which only have demo content.

## What is tested where

- **Rules and queries:** unit tests next to the code in `src/domain`.
- **The server:** `server/**/*.test.ts`, inside of Cloudflare's own runtime with a real D1 (`--project server`). When one of them fails, the
  message is right, but the line number is that of the compiled code.
- **Saving, recovery, undo, tabs, computers, backups:** `src/data/**/*.test.ts` against the real server in the same process, with
  several tabs in one test and a connection that can be cut.
- **Whether an AI can do what the user can do:** `server/ai/complete` and `src/app/ai-pages.test.tsx` compare the app with the tools, and say what is
  missing after a new route, operation, field, setting or page ([how](../server/ai/README.md#how-it-stays-complete)).
- **Components with logic of their own:** `*.test.tsx`, in jsdom. Only where a browser test would be clumsy.
- **Documentation:** `tests/docs/docs.test.ts` fails when a document names a file that no longer exists, or needs the notes of one
  AI tool.
- **The build:** `tests/build` checks the version that Settings shows, the Git hooks, and that React Compiler optimizes
  every component. The compiler skips what it does not understand without a word. To leave a component out on purpose, start it with
  `'use no memo'` and give the reason in a comment. It also covers what a release relies on: the security policy, the migrations on a
  database with data, the steps of `tools/release` and what happens when one fails, and the rules for the workflows of GitHub.
- **The tools:** `tests/tools`, with real databases in temporary folders. Backup and restore are compared value by value, with everything
  that a document can contain (`awkward-content.ts`). Add new kinds of content there.
- **What the user does:** `tests/e2e`, the safety net for refactoring. Most are named after a feature or a subject.

Unit tests get a clock that only goes forward (`src/shared/testing/steady-clock.ts`), because the one of WSL may jump back. Tests
of the server run where that does not help: their clock can jump by ten seconds in both directions, so leave a margin. Messages between
tabs and other things that take time are waited for by their effect, never for a fixed time.

## End-to-end tests

- Every worker starts a server of its own (`tests/e2e/server.ts`), and every test gets a fresh browser profile and the example
  content of Tech on it. Beside it runs the public Worker of Render, at `http://render.localhost:<port>`, as on the website: browsers find that name, Node does not. Ids are stable (`cpt_how-kubernetes-works`), so tests can open pages directly.
  `test.use({ startWith: 'nothing' })` starts without a password and without data.
- `tests/e2e/stored.ts` looks at what the server has stored, and changes it as another computer would. `tests/e2e/canvas.ts` draws in Excalidraw
  and moves what is on its canvas. `tests/e2e/ai.ts` connects an AI.
- A test fails when the page logs an error to the console or violates the security policy (`public/_headers`). `allowErrors` takes one expression for errors that are expected.
- `reload(page)` waits until everything is saved. To test what happens in the last moment, use `page.reload()`.
- Keys go nowhere before the app has started. Use `visit(page, path)` instead of `page.goto` when a test begins with one.
- Find elements by role and name, never by a placeholder. A name matches as part of a longer one, so add `exact: true` for short words.
- One file: `npx playwright test --project=e2e drawings.spec`. It builds the app first, which takes six seconds. `E2E_BUILD=keep` uses
  the build from before, when only a test has changed. The filter applies to the whole path, so `drawings` alone runs everything in a
  folder with that name.

**Ports.** `npm run dev` takes 5181 or the next one that is free, and says which, because the others belong to
other agents. Starting it again tells the address as well. The tests take any free port.

**Folders.** The tests build into `dist-test`, `npm run build` into `dist`, and `npm start` where it is told. A running server delivers whatever is in its folder, so never build into one that belongs to somebody else.
`npm run dev` keeps its data in `.wrangler`; delete that folder to begin again. To see the app as it is built for the website: `npm start -- --data <empty folder>`. Scripts and pictures for a moment belong into `.tmp`, which Git ignores: `/tmp` is shared by all agents.
Within one worktree, Vite allows one development server, and two test runs at once delete each other's results.

## Looking at the app

What is visible has to look right in both themes, in a window of 1,000 pixels, and with the side panel open (`?peek=concept:cpt_api-server`). Good places in the
example content of Tech: `/tech` (a table), `/tech/concepts/cpt_how-kubernetes-works` (a page with a knowledge graph), `/tech/concepts/cpt_java-memory` (a mindmap), `/tech/explore/cpt_api-server`. A beginning for a script in `.tmp`, for which `npm run dev` has to run:

```js
// node .tmp/look.mjs $(cat .wrangler/address)
import { chromium } from '@playwright/test';
const address = new URL(process.argv[2]).origin;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// Before signing in, it reports 401. That is right.
page.on('console', (message) => message.type() === 'error' && console.log(message.text()));
page.on('pageerror', (error) => console.log(error.stack));

// Every run is a new browser. The first one chooses the password, and later ones sign in.
await page.goto(`${address}/tech`);
await page.getByRole('textbox', { name: /password/i }).fill('only for development');
await page.keyboard.press('Enter');
await page.getByRole('grid').waitFor();
const example = page.getByRole('button', { name: 'Add example content' });
if (await example.isVisible()) await example.click();
await page.getByRole('link', { name: 'API server' }).waitFor({ timeout: 120_000 });

await page.goto(`${address}/tech/concepts/cpt_how-kubernetes-works`);
await page.getByRole('textbox').first().waitFor();
const theme = page.getByRole('button', { name: /^Use (dark|light) theme$/ });
await page.screenshot({ path: '.tmp/one-theme.png' });
await theme.click();
await page.screenshot({ path: '.tmp/other-theme.png' });
await theme.click();
await browser.close();
```

A scenario only does what its author has thought of, so use what is new the wrong way as well: type without a click into the field first, press Enter too early and Escape in the middle, write ordinary
sentences with the characters that it reacts to, do it twice, go back, reload. "@" once created concepts that nobody wanted, and all tests had passed.

## Performance

`npm run test:perf` takes five minutes and fails when a target is missed. It measures one thing after the other with the production build, so let nothing else run
meanwhile. "Example" is the example content, and "Stress" is 31 times as much, 2,232 concepts. Median and worst time from the input to the frame that shows the result, on 2027-01-01:

| Interaction                                             | Target | Example       | Stress      |
| ------------------------------------------------------- | ------ | ------------- | ----------- |
| Open a context menu                                     | 50 ms  | 9 / 20 ms     | 10 / 22 ms  |
| Open a cached document                                  | 100 ms | 46 / 53 ms    | 46 / 53 ms  |
| Filter a table                                          | 100 ms | 12 / 18 ms    | 7 / 13 ms   |
| Find words in all texts¹                                | 300 ms | 86 / 87 ms    | 87 / 103 ms |
| Open an Excalidraw drawing with 1,000 shapes            | 100 ms | 41 / 44 ms    |             |
| Type a letter in a document of 100 pages                | 50 ms  |               | 15 / 19 ms  |
| Write a letter on a mindmap with 300 branches           | 50 ms  |               | 12 / 13 ms  |
| Start for the first time in a browser²                  | 4 s    | 2.4 s         |             |
| Every other start²                                      | 1.5 s  | 0.38 / 0.59 s |             |
| Open a document that is not in this browser yet²        | 0.5 s  | 0.21 / 0.86 s |             |
| Scripts for each step³ of dragging a main branch of 300 | 5 ms   |               | 3.9 ms      |
| … of scrolling a table, or 1,000 shapes                 | 4 ms   | 1.2 / 3.1 ms  | 1.3 ms      |

Nothing measures a knowledge graph yet: making a concept in it, opening it, and dragging one node or all of them.

¹ The app waits 50 ms before it asks, in case another letter follows.
² With 150 ms of delay for every request, as if the server was far away.
³ The user's screen shows 200 frames a second. That leaves 5 ms for each, and the browser needs a part of them to draw. The one of the tests shows 60, so its frames hide what is too slow.

**When something stops for him, measure where he sees it.** WSL has no graphics card, so every picture takes far longer there. The Chrome of Windows can be controlled
from WSL without a visible window: run a script with `playwright-core` and `channel: 'chrome'` by the `node.exe` of Windows, in a folder of Windows, and let it open a test server
in WSL. With his graphics card, drawing, moving and zooming took 1 to 4 ms for a frame with 120 shapes, also with large images and after hours (2026-12-29). Two things remain, and are not
ours: in a new browser profile, the first shapes stop once for 0.1 to 0.2 s, while Chrome prepares the graphics card; and without one, the color filter of Excalidraw's dark theme takes half of each
frame. Chrome does without it when "Use graphics acceleration when available" is off in its settings.

**The server** needs 0.3 to 2 ms of CPU here for a usual request, and up to 4 ms for the largest: 300 concepts of a graph, the most that an AI can send at once (50 new concepts, 30,000 characters of text, or 200,000 of HTML for Render), and
each request that takes back what an AI has done. Cloudflare's free plan allows 10 ms, its computers are 3 to 4 times slower, and it tolerates exceptions. Measured on the website with `wrangler tail`, in
110 requests on 2026-12-26: median 3 ms, nine of ten below 9 ms, the worst 17 ms, and none was stopped.

| What                                  | CPU at Cloudflare                                                  |
| ------------------------------------- | ------------------------------------------------------------------ |
| Save a usual text, or one of 20 pages | 3 to 5 ms                                                          |
| Save a text of 100 pages (680 kB)     | 6 to 13 ms                                                         |
| Search                                | 3 to 4 ms, up to 17 ms when several very long texts have the words |
| The first request after a pause       | 8 to 17 ms, because the server has to start                        |

Closest to the limit is what nobody has needed yet: taking back 2,000 new concepts (20 requests of up to 9 ms here), and combining a note that both have changed when it has more than 100
paragraphs (11 ms here for 100, 21 for 200), because none of his sentences may get lost. If Cloudflare ever stops that, look at `rescueWords` (`src/domain/undoing/text-rescue.ts`).

**What an AI reads.** Which pages lead to a concept is found among all pages with links or drawings (`server/uses`). Reading one concept with everything read 2,200 rows with the 2,232 concepts of "Stress", so an AI that reads
all of them one by one needs nearly the 5 million rows of a day. The app itself never asks for it. An index by the concept that is led to would solve it, and would cost written rows.

## Random tests

They find what nobody thinks of: each of them lets several computers, tabs, AIs and the user do anything, and then checks a promise. Whoever changes one of these parts lets its test run with many more. Every one says in its failure how to repeat it.

| Test                                 | Promise                                                                                                                       | Many more                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `src/data/simulation`                | Nothing that was typed is lost, whatever happens to tabs, connections and the server. For something new: a line in `steps.ts` | `HISTORIES=500`                             |
| `src/domain/document/merge-random`   | A page that two change has every word, note and link of both, and nothing twice                                               | `ROUNDS=100000`                             |
| `src/domain/join-drawings`           | The same of a drawing, and no arrow leads nowhere                                                                             | `ROUNDS=10000`                              |
| `src/domain/undoing/job-random`      | "Undo all" of an AI leaves everything that somebody else has done                                                             | `SEEDS=10000`, and `FROM` for the first one |
| `src/domain/undoing/text-random`     | The same for the words of a page                                                                                              | `SEEDS=100000`                              |
| `src/features/documents/two-editors` | Undo in one editor leaves what was written in the other                                                                       | see there                                   |
| `src/data/same-rules`                | Filters, and the order of practice, have the same answer in the app and for programs                                          | `ROUNDS=1000`                               |
| `server/uses/links`                  | App and database find the same links in a page and a drawing                                                                  | the number in it                            |

## What is missing

- **Scenarios** that were taken out with Main and Draft, and are worth having again when somebody works there: a part of one drawing that is pasted into one of the other workspace (in Git as of `c221c3dc^`), and a mindmap that is written in one tab and looked at in another.
- **Tables:** choosing rows and moving with the keyboard have only the scenarios. The unit tests from before are in Git: `git show 2cc90536^:src/shared/ui/data-table/table-model.test.ts`.
- **The performance of a knowledge graph:** making a concept, opening it, dragging (`tests/perf/interactions.ts`).
- **Hardly or never tried by hand:** Firefox, only the keyboard, typing Vietnamese with an input method, very long names and pages, 10,000 concepts with 20 fields, practice with thousands, and a real AI that is connected.
