# Working on HaoStudy

A personal knowledge base and interview-revision app for one user, meant to be used and changed daily for years. React
single-page app; all data is in the browser, there is no server yet. The user judges the product by using it and does not
review code, so **you** are responsible for quality.

## Before you start

1. Read [docs/STATUS.md](docs/STATUS.md): current state, next steps, limitations.
2. Find the module below and read its `README.md`. It names the files that matter. Do not read the whole repository.
3. If behavior changes, read its spec in `openspec/specs/<capability>/spec.md`.

| Path                      | What                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain`              | Entities, business rules, queries. Pure TypeScript                                                                                                                                    |
| `src/data`                | Store, transactions, undo, saving, recovery, backup                                                                                                                                   |
| `src/shared`              | Design system, tokens, preferences, shortcuts                                                                                                                                         |
| `src/navigation`          | URLs and side panel                                                                                                                                                                   |
| `src/features/<name>`     | topics, documents, drawings, table-views, knowledge, questions, graph-canvas, boards, exploration, revision, settings, ai-access                                                      |
| `src/app`                 | Shell, router, startup                                                                                                                                                                |
| `src/mock-data`           | Demo content and its generator                                                                                                                                                        |
| `mcp`                     | Server side of AI access (MCP), part of the Vite server                                                                                                                               |
| `tests/e2e`, `tests/perf` | Scenarios in a real browser, performance targets                                                                                                                                      |
| `docs`                    | [architecture](docs/architecture.md), [domain rules](docs/domain.md), [UX](docs/ux.md), [testing](docs/testing.md), [decisions](docs/decisions/README.md), [backlog](docs/BACKLOG.md) |

Skills for recurring tasks are in `.agents/skills`: `verify-app`, `add-feature`, `change-data-model`, `maintain-repo`.

## Rules

1. **Never lose the user's knowledge.** Stored data changes only through migrations. Deleting offers Undo. When in doubt about
   data, stop and add a test first.
2. **Rules live in the domain.** Components call actions, actions call `transact` with domain operations. No component changes
   entities on its own.
3. **Respect the boundaries** in `.dependency-cruiser.cjs`. Import other features through `index.ts`. A library is imported only in the
   folder that owns it, so that it stays replaceable.
4. **Reuse before you build.** Look into `src/shared/ui` and the patterns in `docs/ux.md` first. Colors and sizes come from tokens.
5. **Build what is needed now.** No options, layers or abstractions for later. Two similar places are fine; extract at the third, or when
   they must not diverge.
6. **Keep files focused.** Around 300 lines is a reason to look for a second responsibility.
7. **Comments explain why**, never what.
8. **Ids and URLs are stable.** People bookmark them, and tests use them.
9. **A new dependency needs a reason** that is worth a line in `docs/decisions`. Pin its version.

## Commands

```bash
npm run dev                         # http://localhost:5181 (PORT=5191 in a second worktree)
npm run check                       # runs by itself before every commit and merge, but not in a rebase or cherry-pick
npx vitest run src/domain           # unit tests of one module
E2E_PORT=5191 npx playwright test --project=e2e boards.spec   # scenarios against a running dev server
npm run test:e2e                    # all scenarios on a production build
npm run test:perf                   # after changes to tables, boards, editor or data layer
```

Port 5180 and the folder `dist-app` are the user's running app with real data. Never use them, and never run `npm start`. In a second
worktree, choose your own `PORT` and `E2E_PORT` ([testing](docs/testing.md)).

## Workflow

1. **Understand.** State what should be different for the user. Small and clear: start. Several sessions or a real choice: write a
   short proposal in `openspec/changes/<name>/proposal.md`.
2. **Change** the smallest set of files. Improve what you touch, leave alone what you do not.
3. **Test.** Reproduce a bug with a failing test before fixing it. New behavior gets a scenario in `tests/e2e`.
4. **Look at it.** Open the app in a browser, use the feature, check both themes and the console (`verify-app`). A passing build proves
   nothing about a feature.
5. **Write it down** in the same commit: behavior in the spec, structure in the module README, progress in `docs/STATUS.md`.
6. **Commit** with a message that says what changes for the user (`feat(boards): …`). When a check refuses it, fix the cause; never use
   `--no-verify`. Do not push or publish without being asked.

If you cannot finish, describe the state and the next step in `docs/STATUS.md` so that the next agent can continue.
