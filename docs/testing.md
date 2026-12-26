# Testing

| Command                          | Runs                                                                                                  | Takes |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ----- |
| `npm run check`                  | types, lint, format, module boundaries, unused code, all unit tests                                   | 40 s  |
| `npm run test:e2e`               | every critical scenario in a real browser, with a real server                                         | 2 min |
| `npm run test:perf`              | the performance targets below, and what requests cost                                                 | 1 min |
| `npm run specs`                  | the format of the functional specs                                                                    | 5 s   |
| `npx vitest run <path>`          | unit tests of one module                                                                              | 1 s   |
| `npx vitest run --project tools` | the tools, with databases and backups in temporary folders. Not part of `check`, but GitHub runs them | 90 s  |

`check` runs by itself before every commit and merge, and refuses it when something fails (`.githooks`, switched on by
`npm install`). It looks at the files as they are, not only at what is part of the commit. When nothing but Markdown has changed, only what
reads documents is checked (`check:docs`): a new test of that kind has to be named there. Git does not ask it for commits that
`rebase`, `cherry-pick` and `revert` make, so run it yourself after those. Run `test:e2e` when behavior
changed, and `test:perf` after changes to tables, boards, the editor or the data layer.

## What is tested where

- **Rules and queries:** unit tests next to the code in `src/domain`.
- **The server:** `server/**/*.test.ts`, inside of Cloudflare's own runtime with a real D1 (`--project server`). When one of them fails, the
  message is right, but the line number is that of the compiled code.
- **Saving, recovery, undo, tabs, computers, backups:** `src/data/**/*.test.ts` against the real server in the same process, with
  several tabs in one test and a connection that can be cut.
- **Components with logic of their own:** `*.test.tsx`, in jsdom. Only where a browser test would be clumsy.
- **Demo content:** `src/mock-data/content.test.ts` checks completeness, references and copied wording.
- **Documentation:** `tests/docs/docs.test.ts` fails when a document names a file that no longer exists, or when an AI
  tool no longer finds `AGENTS.md` and the skills.
- **The build:** `tests/build` checks the version that Settings shows, the Git hooks, and that React Compiler optimizes
  every component. The compiler skips what it does not understand without a word. To leave a component out on purpose, start it with
  `'use no memo'` and give the reason in a comment. It also covers what a release relies on: the security policy, the migrations on a
  database with data, the steps of `tools/release` and what happens when one fails, and the rules for the workflows of GitHub.
- **The tools:** `tests/tools`, with real databases in temporary folders. Backup and restore are compared value by value, with everything
  that a document can contain (`awkward-content.ts`). Add new kinds of content there.
- **What the user does:** `tests/e2e`, one file per spec in `openspec/specs`. This is the safety net for refactoring.

Unit tests get a clock that only goes forward (`src/shared/testing/steady-clock.ts`), because the one of WSL may jump back. Tests
of the server run where that does not help: their clock can jump by ten seconds in both directions, so leave a margin. Messages between
tabs and other things that take time are waited for by their effect, never for a fixed time.

Test behavior, not implementation. A new rule gets a unit test, a new user-visible behavior an end-to-end scenario,
and a bug a test that failed before the fix. Do not repeat the same case on several levels.

## Random histories of the data layer

`src/data/simulation` finds ways to lose data that nobody has thought of. Tabs on two computers and a program write, delete, undo, restore,
go offline, lose answers, crash and replace all data at random, against the real server. At the end, everything that was typed must still
be in the data, the history, the trash, an earlier version or a journal, and nothing twice. All tabs must show what is stored, and reviews,
files, boards and connections must be right, partly also in data that was put aside.

`npm run check` repeats the same few histories. After every change to `src/data/persistence`, `sync.ts`, `merge.ts`, `recovery.ts`, `belongings.ts`
or `server/workspaces`, run many new ones, about two in a second. Each command takes others, so several can run at the same time:

```bash
HISTORIES=500 npx vitest run src/data/simulation
SEED=123 npx vitest run src/data/simulation               # one of them again
SEED=123 WORD=title4 npx vitest run src/data/simulation   # and where this word is after each step
```

When one fails, the output has its seed and all that has happened. The same seed leads to the same history, because time is simulated and
chance comes from the seed. That is only true for the same code: after a change to the app, the seed can lead to another history.
Keep what you find as a short test next to the file that was wrong. A new kind of step belongs into `steps.ts`, with its weight.

Not covered: requests that take too long, backups as ZIP files, drawings within texts, and everything that only a real browser does.

## End-to-end tests

- Every worker starts a server of its own (`tests/e2e/server.ts`), and every test gets a fresh browser profile and fresh demo
  content on it. Ids are stable (`cpt_rate-limiting`, `brd_redis-overview`), so tests can open pages directly.
  `test.use({ startWith: 'nothing' })` starts without a password and without data.
- `own-computer.spec.ts` is the exception: it runs the real `npm start` and the tools, with a data folder and a port of its own.
- `tests/e2e/stored.ts` looks at what the server has stored, and changes it as another computer would.
- A test fails when the page logs an error to the console or violates the security policy (`public/_headers`). `allowErrors` takes one expression for errors that are expected.
- `reload(page)` waits until everything is saved. To test what happens in the last moment, use `page.reload()`.
- Keys go nowhere before the app has started. Use `visit(page, path)` instead of `page.goto` when a test begins with one.
- Find elements by role and name, never by a placeholder. A name matches as part of a longer one, so add `exact: true` for short words.
- One file: `npx playwright test --project=e2e boards.spec`. It builds the app first, which takes six seconds. `E2E_BUILD=keep` uses
  the build from before, when only a test has changed. The filter applies to the whole path, so `boards` alone runs everything in a
  folder with that name.

**Ports.** 5180 is the user's own app and data; never test there. 5181 is `npm run dev`; a second worktree needs its own `PORT`. The
tests take any free port.

**Folders.** `npm start` builds the user's app into the folder with the user's data (`~/.haostudy/app`), the tests build into `dist-test`, and
`npm run build` into `dist`. A running server delivers whatever is in its folder, so never build into one that belongs to somebody else.
`npm run dev` keeps its data in `.wrangler`; delete that folder to begin again. To try the real `npm start`, give it both a folder and a port:
`npm start -- --data <empty folder> --port 5190`.
Within one worktree, Vite allows one development server, and two test runs at once delete each other's results.

## Looking at the app

After visual changes take screenshots in both themes and look at them. `.agents/skills/verify-app` has a script.

## Performance

Measured on 2026-12-25 with the production build and `npm run test:perf`, on a fast PC with nothing else to do. "Demo" is the complete demo
workspace (539 concepts, 2,379 connections, 1,021 questions, a board with 100 nodes), "stress" what many years could lead to (5,000 questions,
a board with 300 nodes). Median and worst time from the input event to the frame that shows the result:

| Interaction                                      | Target  | Demo          | Stress       |
| ------------------------------------------------ | ------- | ------------- | ------------ |
| Create a concept on a board                      | 50 ms   | 12 / 29 ms    | 25 / 64 ms   |
| Open a context menu                              | 50 ms   | 15 / 54 ms    | 21 / 75 ms   |
| Open a cached document                           | 100 ms  | 61 / 74 ms    | 72 / 78 ms   |
| Filter all questions                             | 100 ms  | 8 / 11 ms     | 12 / 20 ms   |
| Restore a board                                  | 100 ms  | 42 / 59 ms    | 79 / 97 ms   |
| Find words in all texts²                         | 300 ms  | 85 / 104 ms   | 153 / 163 ms |
| Frame time while moving canvas or node           | 16.7 ms | 16.7 / 16.8   | 16.7 / 16.8  |
| Type a letter in a document of 100 pages         | 50 ms   |               | 21 / 60 ms   |
| Start for the first time in a browser¹           | 4 s     | 2.2 s         |              |
| Every other start¹                               | 1.5 s   | 0.41 / 0.42 s |              |
| Open a document that is not in this browser yet¹ | 0.5 s   | 0.24 / 0.39 s |              |

¹ With 150 ms of delay for every request, as if the server was far away.
² Measured on 2026-12-26 on a busy computer. The app waits 50 ms before it asks, in case another letter follows.

**The server.** Writing for 15 seconds sends 3 requests, dragging a node five times sends one. A usual request needs 0.3 to 2 ms of CPU
here, and Cloudflare's computers are about 2.5 times slower, for a limit of 10 ms. The exception is a text of 100 pages (680 kB): saving
it takes 5 ms here, so it may be too much for the free plan when it happens often. So does the first search after an import, which prepares all
texts at once; later ones prepare only what was changed. Importing the demo content writes 27,000 of the 100,000
rows that are free per day. Memory of the page: 11 MB after the start, 20 MB after 15 documents and 3 boards.
