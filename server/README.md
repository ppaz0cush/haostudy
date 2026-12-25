# server

The backend: one Cloudflare Worker with a database (D1) and a store for files (R2). It runs locally in the same runtime.

```
request ─► app.ts: headers, errors ─► auth: who is it? ─► routes.ts of a module ─► its services ─► records/ ─► D1
```

| Folder         | Responsibility                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `migrations/`  | The database, as plain SQL. The rules for changing it are at the top of the first file                 |
| `records/`     | How records map to tables. `definitions.ts` is the only place that knows both; all SQL is made from it |
| `workspaces/`  | Saving, catching up, loading, importing, switching to other data                                       |
| `history/`     | Earlier versions of documents and drawings                                                             |
| `files/`       | Images and other files                                                                                 |
| `auth/`        | Password, sessions, keys for programs, limit of attempts                                               |
| `settings/`    | What the user has chosen, and how much space is used                                                   |
| `maintenance/` | Health                                                                                                 |
| `http/`        | Errors, routes and headers, the same everywhere. Refuses addresses that are not safe                   |
| `testing/`     | Helpers for tests, which run inside of the Workers runtime                                             |

## Rules

- **10 ms of CPU per request**, and Cloudflare's computers are about 2.5 times slower than a fast PC. Let SQLite build and split JSON, do
  not parse what is only passed on, page large lists, and never hash a password here. Passing on 300 kB takes about 1 ms, compressing
  80 kB as well. `npx playwright test --project=perf server.spec` prints what every request costs, also in rows of the database.
- **No transactions that look first and decide then.** Everything belongs into one `batch()`, whose first statement is a guard that
  fails when the workspace has moved on (`isRefusedByGuard` in `workspaces/workspaces.ts`).
- **The server never repairs what it gets.** Foreign keys refuse what does not fit. The client knows what the user wanted.
- Routes only check and translate. Rules are in the domain or in a service.
- A new route needs `summary` and `tags`: they are the documentation for AI agents (`/api/v1/openapi.json`). It is private unless it is
  added before `requireSession` in `app.ts`; a test lists the exceptions.
- Log what happened, never the content of a request. It is the user's knowledge.

Tests: `npx vitest run --project server`. How saving works and why: `openspec/changes/add-backend/design.md`.
