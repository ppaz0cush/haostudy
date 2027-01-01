# server

The backend: one Cloudflare Worker with a database (D1) and a store for files (R2). For development it runs in the same runtime on a computer.

```
request ─► app.ts: headers, errors ─► auth: who is it? ─► routes.ts of a module ─► its services ─► records/ ─► D1
```

| Folder                                                                                             | Responsibility                                                                                                       |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `migrations/`                                                                                      | The database, as plain SQL. [What has to be true after a change](../docs/database.md)                                |
| `records/`                                                                                         | How records map to tables. `definitions.ts` is the only place that knows both; all SQL is made from it               |
| `workspaces/`                                                                                      | Saving, catching up, loading, importing, switching to other data. `spaces.ts`: [Tech and Life](#tech-and-life)       |
| `history/`                                                                                         | Earlier versions of texts, drawings and fields, the trash, how long they are kept, and `restoring/` them             |
| `activity/`                                                                                        | What each AI has changed, undoing all of it, and bringing it back. Has a README of its own                           |
| `files/`                                                                                           | Images and other files. Space is reserved before a file arrives, because beyond 10 GB they cost money                |
| `auth/`                                                                                            | Password, sessions, keys for programs, limit of attempts. `access.ts` says who may do what                           |
| `connect/`                                                                                         | Lets an AI in: signing in by the open standard (OAuth 2.1), and what protects that                                   |
| `settings/`                                                                                        | What the user has chosen, and how much space is used                                                                 |
| `maintenance/`                                                                                     | Health, and everything that is stored, for a backup over the internet (`tools/stored/remote.ts`)                     |
| `concepts/`, `lines/`, `topics/`, `fields/`, `folders/`, `table-views/`, `practice/`, `documents/` | What programs and AI agents can read and change. `schema.ts` says what it looks like for them                        |
| `drawings/`                                                                                        | What they can only read                                                                                              |
| `public/`                                                                                          | What everybody can open without a password, and nothing else, see [below](#what-is-public)                           |
| `render/`                                                                                          | Pages of HTML, see [below](#render), and the door to what is public                                                  |
| `overview/`, `search/`, `graph/`, `mentions/`, `uses/`                                             | Finding one's way. The app uses `search/`, `mentions/` and `uses/` as well, for what is inside of texts and drawings |
| `ai/`                                                                                              | The tools of all AIs that are connected. They use the services above. [How](ai/README.md)                            |
| `shared/`                                                                                          | What these areas have in common: selecting, reading and changing records                                             |
| `http/`                                                                                            | Errors, routes, headers and the OpenAPI document, the same everywhere. Refuses addresses that are not safe           |
| `testing/`                                                                                         | Helpers for tests, which run inside of the Workers runtime                                                           |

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
- **Nobody draws here,** because arranging shapes takes more computing than the free plan allows ([why](../docs/decisions/0017-only-the-user-draws.md)). A drawing only leaves a page when its own block is removed (`requireDrawingsKept` in `documents/documents.ts`), and a page only gets one that exists and is on no other.
- **A question on a page is a block and a line** (`documents/questions.ts`), as in the app. Nothing happens to the line when the block goes.
- **A name of its own:** `shared/names.ts` finds who is called like something, with an index for the number of letters because the database cannot compare names itself, and `requireFreeName` refuses a second concept with a name. Whoever brings one back loads `withNames` with `numbered`, so that the domain can put a number behind it.
- **Names or ids:** a program names a type, a field and a choice as the user does, and `fields/names.ts` finds them. Values of fields are always a list of texts for programs (`fields/values.ts`).
- **One filter** for `GET /concepts`, `list_records` and table views: `table-views/filter.ts` turns what programs send into a `TableFilter` and back, and `shared/table-filter.ts` makes SQL of that.
- `Idempotency-Key`: the answer is saved together with the change (`shared/remembered-answers.ts`), for a day. AIs do not send one, so their
  calls are recognized by what they say, for ten minutes and only while nobody has touched what the call has made.
- `edit` also **notes every change for its job**, so that the user can take back everything that an AI has done for one request (`activity/`). The header
  `X-HaoStudy-Job` says which one.
- **Filters, the order of practice, the search and the graph** exist twice: the app looks at what it has in memory (`src/domain/queries`), and
  the server asks the database, because it cannot load everything for each request. Filters are made of the same `meaningOf`, so only the single questions are written twice. Tests compare both for the search and the graph: `search/rules.test.ts`,
  `search/narrowing.test.ts` and `graph/graph.test.ts`. None does yet for filters and for the order of practice (`concepts/practice-order.ts`).

## Tech and Life

The user has two [workspaces](../docs/model.md#workspaces), which know nothing of each other except the kinds of line. There is one set of routes. The pages are under `/tech` and `/life`, but the API of Tech has nothing in front (`BASES` in `src/domain/spaces.ts`): `app.ts` takes `/life` off the path and gives the request `inSpace(env, space)`, a database for
which `'current'`, `'kept'` and `'importing'` in a statement mean those of Life. A tool of an AI gets the same when it is asked for Life (`ai/tool.ts`). So write everything as if there was one workspace, and:

- **Use the `env` or `db` that you were given,** and name a status only inside of a statement. `isCurrent` and its neighbors (`workspaces/workspaces.ts`) are for TypeScript, and `tests/build/statuses.test.ts` finds the rest.
- **What has to see both,** such as the daily tidying, says `LIKE '%current%'` ([statuses](../docs/database.md#workspaces)). What differs between them is a `Record<Space, …>`.
- **Nothing is practiced in Life.** The domain knows what that means (`isAboutPractice` in `src/domain/spaces.ts`), and `REFUSED` in `workspaces/spaces.ts` says it. `requireSuitable` refuses it wherever something is stored, and says why.
- **The kinds of line** are [the same in both](../docs/decisions/0026-shared-kinds.md). `saveChanges` does it (`workspaces/shared-kinds.ts`), so nobody else has to think of it.
- `workspaces/spaces.test.ts` fills both of them and asks every route and every tool that reads for what is in the other one. It finds new ones by itself.

## What is public

The user can show single concepts and pages of Render to everybody who has the link ([why like this](../docs/decisions/0027-sharing.md)). It is at an address of its own, and the only thing that strangers can reach.

```
everybody   render.<name>.workers.dev/<link> ──► render/door ──► Pages (index.ts) ──► public/send.ts ──► public/kinds.ts ─► concept/ or ../render/send.ts
the user    HaoStudy, "Share"                ──► /api/v1/sharing ──► public/routes.ts ─► public_links
```

- **What is in `public_links` is public, and nothing else is.** `links.ts` is the only file that reads and writes it. No AI, no program and no backup changes it or gets the list; an AI is only told of a page that it reads or changes that others can read it.
- **`render/door` is a second Worker** with an address of its own, and passes on whatever it is asked. It can reach only `Pages`, no data and no other route. It uses `public/notice.ts`, so nothing there may need the rest of the server. What it has itself are the
  files of the page for strangers, so that they cost no requests.
- **What is private gets the answer of what does not exist:** `nothingHere`, after the same look into the database. A kind that finds out later that there is nothing returns null, and never an answer of its own. What cannot be a link never asks the database, because anybody can send requests.
- **Nothing there knows the session of HaoStudy,** and nothing may set one. A page of Render can run any script at this address. He himself comes to a private page with a [pass for it](#render).
- **`public/concept` is a list of what is sent,** not of what is left out: `text.ts` for blocks and styles, `drawing.ts` for drawings, `links.ts` for everything that leads somewhere. Something new in the app stays at home until somebody has decided about it there; the compiler or `allowed.test.ts` asks for that. Each
  request looks at the page as it is saved, so a file or a drawing can be had only as long as the page shows it.
- **What ends it are triggers** (`0004_public_links.sql`): deleting the concept, and putting data aside.
- **Another kind** is a word in `types.ts`, an entry in `kinds.ts`, a folder that says what strangers get, and a trigger for its end.
- **The page itself** is `reader.html`, which is part of the app: [src/app](../src/app/README.md). `sendConcept` puts the content into it.
- **Without the door,** in `npm run dev`, the name `render.localhost` stands for it (`isPublicAddress`). `RENDER_ADDRESS` says where it is on the website, and only a release knows that.

## Render

Pages of HTML, at [the same address](../docs/decisions/0020-render.md). They are no records and belong to no workspace: `/api/v1/render/pages` is for the user in the app, `pages.ts` reads and writes them, and `send.ts` is what strangers get of one that is public.

[A private one](../docs/decisions/0028-private-pages.md) is only for him:

```
HaoStudy    /render#open=<link>                 ──► POST /api/v1/render/open ──► passes.ts: a ticket, for a minute and once
the browser <address>/<link>?haostudy-ticket=…  ──► private.ts takes it       ──► 303 to /<link>, with the pass as a cookie for this page
            <address>/<link>                    ──► private.ts               ──► the HTML, as a stranger for every other page
```

- **Everything about who gets a private page is in `private.ts`** and its answer for everybody else is null, which becomes `nothingHere`. It looks at how the browser asks, because a script of another page sends the pass along as well.
- **It comes with a script in front** (`memory.ts`), which is [src/page-script](../src/page-script/README.md), and with what the page remembers. The script saves to `/.memory` at the same address, with a token that opens nothing. What is stored in `render_memory` only means something to that script.
- **Nothing makes a page public but `isPublic: true`** in a change from the user. `addPage` cannot, and no other change does.

- **HTML is never sent as a page from the address of the app.** It could do there whatever the user can. The app gets it like every other file, as something to download.
- What the app does goes straight into the list (`pages.ts`). What an AI or a program does belongs to a job, which brings back also what it has deleted or replaced (`programs.ts`, `state.ts`, `activity/pages.ts`). It never decides who can open a page: a test tries that with a tool and with a key.

## Where a change goes

How something is stored comes first: [docs/database.md](../docs/database.md#what-has-to-be-true-after-a-change). Then, for programs and assistants:

**A new field.** `schema.ts` of its area: `to…` for reading and `content` for writing, both reported by the compiler. What can be sent to
create and to change follows from `content`. Nothing reports these:

- a filter: `table-views/filter.ts` and `shared/table-filter.ts`, and in the app `src/domain/queries/table-filter.ts`
- one that nobody may set, because it never changes or follows from something else: `FIXED` in `history/restoring/values.ts`, or an earlier value could be put back
- words that the search should find: `SOURCES` in `search/waiting.ts`, and `FORM` in `search/texts.ts` has to be raised. There is one text for each table, besides the title. A second one also has to be joined in `TEXT` and `SIZE` there, and `toResult` in `search/search.ts` has to say
  where the words were found

**A new kind of record.** A folder like `topics/`, added in `app.ts`. The compiler asks for its names (`shared/references.ts`), for its place
in the overview (`overview/overview.test.ts`) and for how AIs read it (`ai/things/`). Saving, history and the trash work by themselves. Nothing
reports:

- the search: `FOUND_TYPES` in `src/contract/search.ts`, and `SOURCES` in `search/waiting.ts`
- what the word means: `MEANING` in `overview/overview.ts`, "How things belong together" in `http/openapi.ts`, and `docs/api.md`
- the order of saving: in `PARENTS_FIRST` (`src/contract/stored.ts`) it comes after everything that it refers to. The compiler only asks for it to be there. `LEAVES` in `records/write.ts` are deleted first, because nothing refers to them. Whatever something refers to from now on
  has to leave that list, and what refers to others has to enter it
- whether it is about practice, which Life does not have: `isAboutPractice` in `src/domain/spaces.ts`
- how it is called in the AI activity when it has no title, and what it cannot exist without (`activity/README.md`)
- how it is called in the trash, and whether it is named on its own or with what it belongs to: `RANK` and `NAME` in `history/trash.ts`, `BELONGINGS`
  in `src/features/history/describe-entry.ts`, `ICONS` in its `TrashPage.tsx`
- a text of its own. The compiler asks for it in `src/domain/references.ts`, and from there (`TextCollection`) in most places of `documents/` and `src/data`. Whose text it is, is also
  written in `drawings/drawings.ts`, `tools/stored/owners.ts`, `tools/backup/pages/build-pages.ts`, `adoptText` in `src/domain/operations/restoring.ts`, and in
  `ownerless.ts` and `history.ts` of `src/data`: without that, it is shown as a text that belongs to nothing

**A new question about everything**, such as "which pages link to this concept". Pages are only on the server, so a question about them is
a route with one query, such as `mentions/`. The app asks it through `src/data`, after `persistence.flush()`, because the server does not know
what is not saved yet (`src/data/search.ts`). A question about anything but texts is a function in `src/domain/queries` for the app. If
programs need it as well, it is a route in addition, and a test compares both.

## When something fails

Every error has the same form (`ErrorBody` in `src/contract/api.ts`), with a message that says what to do differently. Throw an `ApiError`
for it. Whatever else is thrown becomes `internal`: the caller only gets the `requestId`, and the log has the reason with the stack under the
same id (`handleError` in `app.ts`).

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

The table `uses` has for every text and drawing to which concepts it leads, and `uses/` all questions about it.

- **It is derived,** as the texts of the search are. `bringUpToDate` (`uses/table.ts`) stands in front of every question, in the same batch, and asks the log what has changed. Nobody who stores something has to think of it.
- **Nothing ever waits,** and there are no portions: the database cuts the links out of the JSON itself (`uses/links.ts`), so the request computes nothing. A row is only written when a link has changed.
- **The app gets what has changed, and counts itself** (`GET /workspaces/{id}/uses`, `src/data/leads.ts`). For filters of the API there are `USE_COUNTS`, `isUsedMoreThan` and `hasDrawing` in `uses/places.ts`, and `uses/only-here.ts` says what would go along with a concept.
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

The app can be published (`docs/deployment.md`). The free plan has limits that a computer in development does not have:

- **10 ms of CPU per request**, and Cloudflare's computers are 3 to 4 times slower than a fast PC ([measured](../docs/testing.md#performance)). Let SQLite build and
  split JSON, do not parse what is only passed on, page large lists, never look through a text letter by letter, and never hash a password here. Passing on 300 kB takes about 1 ms, compressing
  80 kB as well. `npx playwright test --project=perf server.spec` prints what every request costs, also in rows of the database.
- **Rows are limited per day.** A row counts each time it is read, also when it waits in a `MATERIALIZED` part of the query, or is sorted
  (`ORDER BY`, `GROUP BY`, `OVER`). So the search only puts together what is on the page that it returns (`search/`), and the overview
  goes from topic to topic along an index. Of rows that are written, only a fiftieth of that is free, so an index has to be worth it: an ordinary change writes 3 to 17, with its indexes, its history and the note for the job.
- **Whoever is not signed in must not be expensive,** because anybody can send requests. So look first at what costs nothing, and count in
  one statement, because many requests can arrive at the same moment (`auth/attempts.ts`).

Tests: `npx vitest run --project server`. How saving works: [src/data](../src/data/README.md), and why: [decision 0010](../docs/decisions/0010-server.md).
