# Working on HaoStudy

A personal knowledge base and interview-revision app for one user, meant to be used and changed daily for years. React
single-page app with a small server on Cloudflare (Worker, D1, R2), which runs locally as well. The user judges the product by
using it and does not review code, so **you** are responsible for quality.

## Before you start

1. Read [docs/STATUS.md](docs/STATUS.md): current state, next steps, limitations.
2. Find the module below and read its `README.md`. It names the files that matter. Do not read the whole repository.
3. If behavior changes, read its spec in `openspec/specs/<capability>/spec.md`.

The app, `src`:

- `domain`: entities, business rules, queries. Pure TypeScript
- `contract`: what app, server and backups agree on: record checks, upgrades of old data, API types
- `data`: store, transactions, undo, saving on the server, recovery, backup
- `shared`: design system, tokens, preferences, shortcuts
- `navigation`: URLs and side panel
- `features/<name>`: topics, documents, drawings, table-views, knowledge, questions, graph-canvas, boards, exploration, revision, history, templates, settings,
  ai-access, account, welcome
- `app`: shell, router, startup
- `mock-data`: demo content and its generator

Next to it:

- `server`: the backend: API, sign-in, database migrations, saving, history, files. Its README says where a change goes
- `mcp`: server side of AI access (MCP), part of the local Vite server
- `tools`: starting the app, looking into its data, backup and rescue (`npm run tool`), publishing
- `tests/e2e`, `tests/perf`: scenarios in a real browser, performance targets
- `docs`: [architecture](docs/architecture.md), [domain rules](docs/domain.md), [database](docs/database.md), [UX](docs/ux.md), [testing](docs/testing.md),
  [API for programs](docs/api.md), [running and repairing](docs/maintenance.md), [backups](docs/backup.md), [decisions](docs/decisions/README.md),
  [backlog](docs/BACKLOG.md), [publishing](docs/deployment.md)

Skills for recurring tasks are in `.agents/skills`: `continue-work` when something is unfinished, `add-feature`, `change-data-model`,
`investigate-problem`, `verify-app`, `review-changes`, `maintain-repo`, `back-up-and-restore`, `release`, and `work-with-knowledge` for changing what the
user has written instead of the app.

## Rules

1. **Never lose the user's knowledge**, and never change it on your own: no corrections, no summaries, no cleaning up. Stored data changes
   only through migrations, and only grows: never rename, reuse or remove a property ([why](docs/database.md#what-is-stored-only-grows)).
   Deleting offers Undo. When in doubt about data, stop and add a test first.
2. **Rules live in the domain.** Every change goes through `transact` with a domain operation; no component changes entities on its own.
   What is offered in more than one place is an action (`…-actions.ts`).
3. **Respect the boundaries** in `.dependency-cruiser.cjs`. Import other features through `index.ts`. A library is imported only in the
   folder that owns it, so that it stays replaceable.
4. **Reuse before you build.** Look into `src/shared/ui` and the patterns in `docs/ux.md` first. Colors and sizes come from tokens.
5. **Build what is needed now.** No options, layers or abstractions for later. Two similar places are fine; extract at the third, or when
   they must not diverge.
6. **Keep files focused.** Around 300 lines is a reason to look for a second responsibility.
7. **Comments explain why**, never what.
8. **Ids and URLs are stable.** People bookmark them, and tests use them.
9. **A new dependency needs a reason** that is worth a line in [docs/libraries.md](docs/libraries.md). Pin its version.

## Commands

```bash
npm ci                              # after cloning, and when package-lock.json has changed
npm run dev                         # http://localhost:5181 (PORT=5191 in a second worktree)
npm run check                       # runs by itself before every commit and merge, but not in a rebase or cherry-pick
npx vitest run src/domain           # unit tests of one module
npx vitest run --project server     # the server, in Cloudflare's runtime
npx playwright test --project=e2e boards.spec   # scenarios of one file, with a server of their own
npm run test:e2e                    # all scenarios
npm run test:perf                   # after changes to tables, boards, editor or data layer
npx vitest run --project tools      # after changes to tools, migrations or backups
npm run tool                        # looking into data, backup, restore: docs/maintenance.md
```

The scenarios need a browser, once for each computer: `npx playwright install --with-deps chromium`. It asks for the administrator's password, so
ask the user to run it.

Port 5180 and the folder `~/.haostudy` are the user's running app with real data. Never use them. To try the real start, give it a folder and a
port of its own: `npm start -- --data <empty folder> --port 5190`. In a second worktree, choose your own `PORT` ([testing](docs/testing.md)).

## Workflow

1. **Understand.** State what should be different for the user. Small and clear: start. Several sessions or a real choice: write a
   short proposal in `openspec/changes/<name>/proposal.md`.
2. **Change** the smallest set of files. Improve what you touch, leave alone what you do not.
3. **Test.** Reproduce a bug with a failing test before fixing it. New behavior gets a scenario in `tests/e2e`.
   [What to run after which change](docs/testing.md#what-to-run-after-a-change-and-where-a-test-belongs).
4. **Look at it.** Open the app in a browser, use the feature, check both themes and the console (`verify-app`). A passing build proves
   nothing about a feature.
5. **Write it down** in the same commit: behavior in the spec, structure in the module README, progress in `docs/STATUS.md`.
6. **Commit** with a message whose first line says what changes for the user (`feat(boards): …`): he reads those of `feat` and `fix` before he
   updates. When a check refuses it, fix the cause; never use `--no-verify`. The check does not run the scenarios: do that yourself after merging
   branches.
7. **Hand it out** only when the user asks. What is committed on `main` is finished: his app on this computer offers it as an update. The website gets it with
   `npm run release` (skill `release`).

If you cannot finish, leave the work so that the next agent can go on (`continue-work`).

**Several agents at once** work in worktrees of their own, with ports of their own, and with `export VITEST_MAX_WORKERS=4 E2E_WORKERS=2`: too many tests at
once have already brought this computer down. One of them merges. He alone changes `docs/STATUS.md` and `docs/BACKLOG.md`, gives out the next numbers of
migrations, data versions and decisions, and has all scenarios run after every merge.
