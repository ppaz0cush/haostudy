# server

The backend: one Cloudflare Worker with a database (D1) and a store for files (R2). It runs locally in the same runtime.

```
request ─► app.ts: headers, errors ─► auth: who is it? ─► routes.ts of a module ─► its services ─► records/ ─► D1
```

| Folder                                                                                               | Responsibility                                                                                             |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `migrations/`                                                                                        | The database, as plain SQL. The rules for changing it are at the top of the first file                     |
| `records/`                                                                                           | How records map to tables. `definitions.ts` is the only place that knows both; all SQL is made from it     |
| `workspaces/`                                                                                        | Saving, catching up, loading, importing, switching to other data                                           |
| `history/`                                                                                           | Earlier versions of texts, drawings and fields, the trash, and how long they are kept                      |
| `files/`                                                                                             | Images and other files. Space is reserved before a file arrives, because beyond 10 GB they cost money      |
| `auth/`                                                                                              | Password, sessions, keys for programs, limit of attempts. `access.ts` says who may do what                 |
| `settings/`                                                                                          | What the user has chosen, and how much space is used                                                       |
| `maintenance/`                                                                                       | Health, and everything that is stored, for a backup over the internet (`tools/stored/remote.ts`)           |
| `concepts/`, `topics/`, `connections/`, `questions/`, `boards/`, `documents/`, `drawings/`, `views/` | What programs and AI agents can read and change. `schema.ts` says what it looks like for them              |
| `overview/`, `search/`, `graph/`                                                                     | Finding one's way. The app uses `search/` as well, for what is inside of texts                             |
| `shared/`                                                                                            | What these areas have in common: selecting, reading and changing records                                   |
| `http/`                                                                                              | Errors, routes, headers and the OpenAPI document, the same everywhere. Refuses addresses that are not safe |
| `testing/`                                                                                           | Helpers for tests, which run inside of the Workers runtime                                                 |

## The API for programs

The app only synchronizes (`workspaces/`). Programs get routes that explain themselves, one folder per area. How to use them: `docs/api.md`.

- **Reading** selects records with `shared/selection.ts` and turns them into what programs see. Records are never answered as they are
  stored: their names and forms may change, those of the API may not.
- **Writing** goes through `edit` in `shared/edit.ts`. It loads the records that a change needs into a `WorkingCopy`, runs the operations of
  `src/domain/operations` on it, as the app does, and saves the differences with `saveChanges`. When somebody else was faster, it starts
  again. A change that looks at a table that was not loaded fails, because its rules would silently not apply.
- **Texts** are changed block by block (`documents/`). What Markdown cannot express is only replaced when the program says so.
- `Idempotency-Key`: the answer is saved together with the change (`shared/remembered-answers.ts`), for a day.
- The services know nothing about HTTP, so that another way in, such as MCP, can use them.
- **Name the index** for records that belong to others (`belongsTo`). The database has no statistics, believes that there are only a few records,
  and would read all of them. `shared/rows.test.ts` notices that.
- **Read a table once per request.** A row counts each time it is read, also when it waits in a `MATERIALIZED` part of the query, or is
  sorted (`ORDER BY`, `GROUP BY`, `OVER`). So the search only puts together what is on the page that it returns (`search/`), and the overview
  goes from topic to topic along an index. The same test counts both.
- A row that is written costs a thousand times more than one that is read, so an index has to be worth it.

## The search

There is one, for programs and for the app. It looks through texts that are prepared for it (`search_texts`): without capital letters and
accents, by the same `normalizeText` that the app uses for titles. SQLite cannot fold accents, and doing it for every search took seconds.

- **They are derived.** `search/texts.ts` brings them up to date at the beginning of each search, with the log of changes, as a browser
  does. So nobody who writes records has to think of the search, saving does not get slower, and backups leave them out.
- **Raise `FORM`** in `texts.ts` when they are prepared in another way. All of them are made again with the next search. A test notices when
  `normalizeText` has changed.
- The first search after that, after an import, or after somebody was away for more than 90 days prepares everything: about a second for 2,000 long
  texts, and more than the 10 ms that Cloudflare's free plan allows.
- Which passage a result shows is decided by `findPassage` in the domain, only for what is on the page.

## Rules

- **10 ms of CPU per request**, and Cloudflare's computers are about 2.5 times slower than a fast PC. Let SQLite build and split JSON, do
  not parse what is only passed on, page large lists, and never hash a password here. Passing on 300 kB takes about 1 ms, compressing
  80 kB as well. `npx playwright test --project=perf server.spec` prints what every request costs, also in rows of the database.
- **No transactions that look first and decide then.** Everything belongs into one `batch()`, whose first statement is a guard that
  fails when the workspace has moved on (`isRefusedByGuard` in `workspaces/workspaces.ts`).
- **What cannot be undone needs `requireBrowser`.** An AI agent with a key can be misled by a text that it reads. Whatever it does has to end
  in the trash or in the history.
- **Whoever is not signed in must not be expensive.** Anybody can send requests, and rows and requests are limited per day. So look first at
  what costs nothing, and count in one statement, because many requests can arrive at the same moment (`auth/attempts.ts`).
- **The server never repairs what it gets.** Foreign keys refuse what does not fit. The client knows what the user wanted.
- Routes only check and translate. Rules are in the domain or in a service.
- A new route needs `summary`, `description` and `tags`: they are the documentation for AI agents (`/api/v1/openapi.json`), as are the
  examples in its schemas. A test names what is missing. It is private unless it is added before `requireSession` in `app.ts`; another
  test lists the exceptions.
- Log what happened, never the content of a request. It is the user's knowledge.

Tests: `npx vitest run --project server`. How saving works and why: `openspec/changes/add-backend/design.md`.
