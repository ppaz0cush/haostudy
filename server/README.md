# server

The backend: one Cloudflare Worker with a database (D1) and a store for files (R2). It runs locally in the same runtime.

```
request ─► app.ts: headers, errors ─► auth: who is it? ─► routes.ts of a module ─► its services ─► records/ ─► D1
```

| Folder                                                                                                            | Responsibility                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `migrations/`                                                                                                     | The database, as plain SQL. [What has to be true after a change](../docs/database.md)                                        |
| `records/`                                                                                                        | How records map to tables. `definitions.ts` is the only place that knows both; all SQL is made from it                       |
| `workspaces/`                                                                                                     | Saving, catching up, loading, importing, switching to other data. `spaces.ts`: the [other workspaces](#the-other-workspaces) |
| `history/`                                                                                                        | Earlier versions of texts, drawings and fields, the trash, how long they are kept, and `restoring/` them                     |
| `activity/`                                                                                                       | What each AI has changed, undoing all of it, and bringing it back. Has a README of its own                                   |
| `files/`                                                                                                          | Images and other files. Space is reserved before a file arrives, because beyond 10 GB they cost money                        |
| `auth/`                                                                                                           | Password, sessions, keys for programs, limit of attempts. `access.ts` says who may do what                                   |
| `connect/`                                                                                                        | Lets an AI in: signing in by the open standard (OAuth 2.1), and what protects that                                           |
| `settings/`                                                                                                       | What the user has chosen, and how much space is used                                                                         |
| `maintenance/`                                                                                                    | Health, and everything that is stored, for a backup over the internet (`tools/stored/remote.ts`)                             |
| `concepts/`, `topics/`, `connections/`, `questions/`, `boards/`, `documents/`, `drawings/`, `views/`, `subpages/` | What programs and AI agents can read and change. `schema.ts` says what it looks like for them                                |
| `templates/`                                                                                                      | What the user wants texts to start with. Its text is changed like any other                                                  |
| `render/`                                                                                                         | Pages of HTML that everybody with the link can open, see [below](#render)                                                    |
| `overview/`, `search/`, `graph/`, `mentions/`                                                                     | Finding one's way. The app uses `search/` and `mentions/` as well, for what is inside of texts                               |
| `ai/`                                                                                                             | The tools of all AIs that are connected. They use the services above. [How](ai/README.md)                                    |
| `open-tab/`                                                                                                       | What the user sees in an open tab, for AIs. Only on the user's own computer, see [below](#open-tabs)                         |
| `shared/`                                                                                                         | What these areas have in common: selecting, reading and changing records                                                     |
| `http/`                                                                                                           | Errors, routes, headers and the OpenAPI document, the same everywhere. Refuses addresses that are not safe                   |
| `testing/`                                                                                                        | Helpers for tests, which run inside of the Workers runtime                                                                   |

## The API for programs

The app only synchronizes (`workspaces/`). Programs get routes that explain themselves, one folder per area. How to use them: `docs/api.md`.
`topics/` is the simplest one that can do everything: `schema.ts` says what programs see and send, `routes.ts` only checks and
translates, `topics.ts` does it, and `topics.test.ts` asks it like a program (`startProgram`). AIs that are connected use the same services
through tools (`ai/`).

- **Reading** selects records with `shared/selection.ts` and turns them into what programs see. Records are never answered as they are
  stored: their names and forms may change, those of the API may not. Every list is a page (`listPage`).
- **Writing** goes through `edit` in `shared/edit.ts`. It loads the records that a change needs into a `WorkingCopy`, runs the operations of
  `src/domain/operations` on it, as the app does, and saves the differences with `saveChanges`. When somebody else was faster, it starts
  again. A change that looks at a table that was not loaded fails, because its rules would silently not apply.
- **What a service changes is a step** (`shared/steps.ts`): what has to be loaded, and what is done with it. A route carries out one, and a tool of an AI
  several of them at once, all or none. So a rule is written once. A step can run again, and keeps nothing from the time before.
- **Texts** are changed block by block (`documents/`). What Markdown cannot express is only replaced when the program says so.
- **What is drawn can only be read** (`drawings/`, what is on a board, single connections): [only the user draws](../docs/decisions/0017-only-the-user-draws.md), in the app.
- `Idempotency-Key`: the answer is saved together with the change (`shared/remembered-answers.ts`), for a day. AIs do not send one, so their
  calls are recognized by what they say, for ten minutes and only while nobody has touched what the call has made.
- `edit` also **notes every change for its job**, so that the user can take back everything that an AI has done for one request (`activity/`). The header
  `X-HaoStudy-Job` says which one.
- **Filters, the order of practice, the search and the graph** exist twice: the app looks at what it has in memory (`src/domain/queries`), and
  the server asks the database, because it cannot load everything for each request. Tests compare both: `shared/filters.test.ts`,
  `search/rules.test.ts` and `graph/graph.test.ts`. Add whatever else exists twice to them.

## The other workspaces

The user has three workspaces, the main one, [Draft](../docs/decisions/0018-draft.md) and [the Wiki](../docs/decisions/0022-wiki-and-diagrams.md), and two that are to take their place, [Tech and Life](../docs/redesign/model.md#workspaces). They know nothing of each other, except for the kinds of connection of the first two. There is one set of routes. The pages are under `/main`, `/draft`, `/wiki`, `/tech` and `/life`, but the API of the main workspace has nothing in front (`BASES` in `src/domain/spaces.ts`): `app.ts` takes such a name off the path and gives the request `inSpace(env, space)`, a database for
which `'current'`, `'kept'` and `'importing'` in a statement mean those of that workspace. A tool of an AI gets the same when it is asked for one of them (`ai/tool.ts`). So write everything as if there was one workspace, and:

- **Use the `env` or `db` that you were given,** and name a status only inside of a statement. `isCurrent` and its neighbors (`workspaces/workspaces.ts`) are for TypeScript, and `tests/build/statuses.test.ts` finds the rest.
- **What has to see all,** such as the daily tidying, says `LIKE '%current%'`: [the word is in front for Draft and at the end for all since the Wiki](../docs/database.md#workspaces). What differs between them is a `Record<Space, …>`, so that a new one does not compile before it is there.
- **The kinds of connection** are [the same in the main workspace and in Draft](../docs/decisions/0021-shared-kinds.md). `saveChanges` does it (`workspaces/shared-kinds.ts`), so nobody else has to think of it.
- **What a workspace does not have,** the domain knows (`isAboutQuestions` and its neighbors in `src/domain/spaces.ts`), and `REFUSED` in `workspaces/spaces.ts` says it of each. `requireSuitable` refuses it wherever something is stored, and says why.
- `workspaces/spaces.test.ts` fills all of them and asks every route and every tool that reads for what is in another one. It finds new ones by itself.

## Render

Pages of HTML that everybody can open who has the link, at [an address of their own](../docs/decisions/0020-render.md). They are no records and belong to no workspace.

```
the user    HaoStudy /render ──► /api/v1/render/pages ──► pages.ts ─► D1, R2
everybody   render.<name>.workers.dev/<link> ──► door/ ──► Pages (index.ts) ──► public.ts ─► D1, R2
```

- **`door/` is a second Worker** with an address of its own, and passes on whatever it is asked. It can reach only `Pages`, no data and no other route. It uses `notice.ts`, so nothing there may need the rest of the server.
- **`public.ts` answers strangers.** It sends the HTML of a page or says that there is none. What cannot be a link never asks the database, because anybody can send requests.
- **HTML is never sent as a page from the address of the app.** It could do there whatever the user can. The app gets it like every other file, as something to download.
- **Without the door,** on the user's own computer and in `npm run dev`, the name `render.localhost` stands for it (`isPublicAddress`). `RENDER_ADDRESS` says where the pages are on the website, and only a release knows that.
- The routes are only for a browser that has signed in, also for reading. `server/ai/complete/exceptions.ts` says so, and a test tries them with a key.

## Open tabs

`get_screen` and `navigate` (`ai/tools/open-tab.ts`) need the app in a browser. They only exist on the user's own computer, where the server is one
process. On the website, a tab and an AI reach different computers of Cloudflare, so with `ENVIRONMENT` "production" the tools are not in the list, and
`open-tab/routes.ts` answers that there is nothing. The other side is `src/features/open-tab`, what both say is in `src/contract/open-tab.ts`.

- **A tab keeps a WebSocket open.** Requests that wait for the next question would be simpler, but a browser allows about six at a time for all tabs together:
  with some tabs open, the app itself would have to wait. A WebSocket does not count, and shows at once when a tab is closed.
- **Only the request that has accepted a connection may use it.** That is a rule of the runtime. All others put their question into `outbox.ts` and wait.
- **A ticket for each connection.** A browser cannot send the second half of the session with a WebSocket, so the tab asks for a ticket first, with a request like
  every other one. It is valid once, for 30 seconds.
- **First a question, then the work.** The tab that was used last is asked whether it can do something, the others only when it cannot. One that does not
  answer within 4 seconds is asleep: it is forgotten, and connects again when it wakes up. What a tab was told to do is never given to another one, because it may have
  been done.
- **Tests of one request that wakes another one are scenarios** (`tests/e2e/open-tab.spec.ts`), because the Workers runtime of the unit tests does not allow it.
- `npm run dev` starts with an empty memory after each change of the server: reload the tab then.

## Where a change goes

How something is stored comes first: [docs/database.md](../docs/database.md#what-has-to-be-true-after-a-change). Then, for programs and assistants:

**A new field.** `schema.ts` of its area: `to…` for reading and `content` for writing, both reported by the compiler. What can be sent to
create and to change follows from `content`. Nothing reports these:

- a filter: the condition in `list…`, and a line in `shared/filters.test.ts`. That the query in `schema.ts` lacks it is only reported when saved views have it
- one that nobody may set, because it never changes or follows from something else: `FIXED` in `history/restoring/values.ts`, or an earlier value could be put back
- words that the search should find: `SOURCES` in `search/waiting.ts`, and `FORM` in `search/texts.ts` has to be raised. Until now there is one text for each table, besides the title. A second one also has to be joined in `TEXT` and `SIZE` there, and `toResult` in `search/search.ts` has to say
  where the words were found: it would name the description

**A new kind of record.** A folder like `topics/`, added in `app.ts`. The compiler asks for its names (`shared/references.ts`), for its place
in the overview (`overview/overview.test.ts`) and for how AIs read it (`ai/things/`). Saving, history and the trash work by themselves. Nothing
reports:

- the search: `FOUND_TYPES` in `src/contract/search.ts`, and `SOURCES` in `search/waiting.ts`
- what the word means: `MEANING` in `overview/overview.ts`, "How things belong together" in `http/openapi.ts`, and `docs/api.md`
- the order of saving: in `PARENTS_FIRST` (`src/contract/stored.ts`) it comes after everything that it refers to. The compiler only asks for it to be there. `LEAVES` in `records/write.ts` are deleted first, because nothing refers to them. Whatever something refers to from now on
  has to leave that list, and what refers to others has to enter it
- which workspaces have it: what one does not have is named in `src/domain/spaces.ts`, and refused there. A kind that only Tech and Life have is in `ONLY_IN_NEW`
- how it is called in the AI activity when it has no title, and what it cannot exist without (`activity/README.md`)
- how it is called in the trash, and whether it is named on its own or with what it belongs to: `RANK` and `NAME` in `history/trash.ts`, `BELONGINGS`
  in `src/features/history/describe-entry.ts`, `ICONS` in its `TrashPage.tsx`
- a text of its own. The compiler asks for it in `src/domain/references.ts`, and from there (`TextCollection`) in most places of `documents/` and `src/data`. Whose text it is, is also
  written in `textOf` (`documents/read.ts`), `drawings/drawings.ts`, `tools/stored/owners.ts`, `tools/backup/pages/build-pages.ts`, `adoptText` in `src/domain/operations/restoring.ts`, and in
  `ownerless.ts` and `history.ts` of `src/data`: without that, it is shown as a text that belongs to nothing

**A new question about everything**, such as "which texts link to this concept". Texts are only on the server, so a question about them is
a route with one query, such as `mentions/`. The app asks it through `src/data`, after `persistence.flush()`, because the server does not know
what is not saved yet (`src/data/search.ts`); an assistant through `askServer`. A question about anything but texts is a function in `src/domain/queries` for the app. If
programs need it as well, it is a route in addition, and a test compares both.

## When something fails

Every error has the same form (`ErrorBody` in `src/contract/api.ts`), with a message that says what to do differently. Throw an `ApiError`
for it. Whatever else is thrown becomes `internal`: the caller only gets the `requestId`, and the log has the reason with the stack under the
same id (`handleError` in `app.ts`). On the user's computer the log is `errors.log` in the folder of the data (`docs/maintenance.md`).

## The search

There is one, for programs and for the app. It looks through texts that are prepared for it (`search_texts`): without capital letters and
accents, by the same `normalizeText` that the app uses for titles. SQLite cannot fold accents, and doing it for every search took seconds.

- **They are derived.** `search/texts.ts` brings them up to date at the beginning of each search, with the log of changes, as a browser
  does. So nobody who writes records has to think of the search, saving does not get slower, and backups leave them out.
- **Raise `FORM`** in `texts.ts` when they are prepared in another way. All of them are made again with the next search. A test notices when
  `normalizeText` has changed.
- **In portions,** because Cloudflare stops a request after 10 ms. Each search prepares as much as fits into 1 to 2 ms here and notes what is left
  (`search/waiting.ts`), so the next one goes on. That takes several requests after an import, after `FORM` was raised, after somebody was away for more
  than 90 days, and when a program has written many long texts at once. Changing a few records needs one.
- **Nothing is left out quietly.** As long as something waits, the answer has `isIncomplete`, in lists that filter by words as well. The app asks again by
  itself until it is gone (`src/data/search.ts`), with `partial=no`: then nothing is searched before everything is prepared. Whoever calls
  `prepareTexts` has to pass on what it returns.
- A text that is longer than a portion is divided between two lines, or between two words. Words are found on both sides, only a phrase in quotation
  marks that goes across is not.
- Which passage a result shows is decided by `findPassage` in the domain, only for what is on the page.
- **Its filters** are in `search/narrowing.ts`. What they mean for titles is in the domain (`src/domain/queries/search-filter.ts`), and `search/narrowing.test.ts` compares both. A drawing is read before the
  search, because only `linksInDrawing` knows what a link is. That costs one row for each of its shapes, so nothing else of it leaves the database.

## Where a concept is used

Only for Tech and Life. The table `uses` has for every text and drawing to which concepts it leads, and `uses/` all questions about it.

- **It is derived,** as the texts of the search are. `bringUpToDate` (`uses/table.ts`) stands in front of every question, in the same batch, and asks the log what has changed. Nobody who stores something has to think of it.
- **Nothing ever waits,** and there are no portions: the database cuts the links out of the JSON itself (`uses/links.ts`), so the request computes nothing. A row is only written when a link has changed.
- **The app gets what has changed, and counts itself** (`GET /workspaces/{id}/uses`, `src/data/leads.ts`). For filters of the API there are `USE_COUNTS`, `isUsedMoreThan` and `hasDrawing` in `uses/places.ts`.
- **What counts as a link** is said twice: with SQL in `uses/links.ts`, and in `src/domain/document/concept-links.ts`. Raise `FORM` in `uses/table.ts` when it changes.

## Rules

- **No transactions that look first and decide then.** Everything belongs into one `batch()`, whose first statement is a guard that
  fails when the workspace has moved on (`isRefusedByGuard` in `workspaces/workspaces.ts`).
- **What cannot be undone needs `requireBrowser`.** An AI agent with a key can be misled by a text that it reads. Whatever it does has to end
  in the trash or in the history.
- **The server never repairs what it gets.** Foreign keys refuse what does not fit. The client knows what the user wanted.
- Rules are in the domain or in a service, never in a route. The services know nothing about HTTP.
- **Name the index** for records that belong to others (`belongsTo`). The database has no statistics, believes that there are only a few
  records, and would read all of them. `shared/rows.test.ts` notices that for the requests that it lists.
- A new route needs `summary` and `tags`, and for programs also `description` and examples: they are the documentation for AI agents
  (`/api/v1/openapi.json`). A test names what is missing. It is private unless it is added before `requireSession` in `app.ts`; another
  test lists the exceptions.
- Log what happened, never the content of a request. It is the user's knowledge.

## What only matters at Cloudflare

The app can be published (`docs/deployment.md`). The free plan has limits that the user's own computer does not have:

- **10 ms of CPU per request**, and Cloudflare's computers are 3 to 4 times slower than a fast PC ([measured](../docs/testing.md#performance)). Let SQLite build and
  split JSON, do not parse what is only passed on, page large lists, never look through a text letter by letter, and never hash a password here. Passing on 300 kB takes about 1 ms, compressing
  80 kB as well. `npx playwright test --project=perf server.spec` prints what every request costs, also in rows of the database.
- **Rows are limited per day.** A row counts each time it is read, also when it waits in a `MATERIALIZED` part of the query, or is sorted
  (`ORDER BY`, `GROUP BY`, `OVER`). So the search only puts together what is on the page that it returns (`search/`), and the overview
  goes from topic to topic along an index. A row that is written costs a thousand times more, so an index has to be worth it.
- **Whoever is not signed in must not be expensive,** because anybody can send requests. So look first at what costs nothing, and count in
  one statement, because many requests can arrive at the same moment (`auth/attempts.ts`).

Tests: `npx vitest run --project server`. How saving works: [src/data](../src/data/README.md), and why: [decision 0010](../docs/decisions/0010-server.md).
