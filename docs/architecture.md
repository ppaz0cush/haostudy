# Architecture

HaoStudy is a single-page React app with a small server: one Cloudflare Worker with a database (D1) and a store for
files (R2). For development, both run on a computer in the same runtime. [Render](decisions/0020-render.md) is beside it: a page of its own in the app (`render.html`), and a second, tiny Worker at whose address
everybody can open its pages, and [the concepts that are shared](decisions/0027-sharing.md) (`reader.html`). Why things are the way they are is recorded in
[decisions](decisions/), and what the user wants in [the model](model.md).

**There is one root, the concept, and everything new plugs in.** A new fact is a field and a new kind of thing is a type, both without code. A kind of drawing, a block on a page, an action on a table view, a section on the page of a concept, an entry of "+ New" and what a field can hold are each
a file or folder of its own and one line in a list ([all of them](../src/features/README.md#what-is-plugged-in)), and can be taken away without touching the others.

## Layers

```
app         composition root: router, shell, side panel, command palette, startup
features/*  one folder per capability: UI and view state
navigation  URL builders and side-panel state shared by all features
data        in-memory store, transactions, undo, saving on the server, documents, backup
shared      design system (ui), generic hooks and helpers, preferences
contract    what app and server say to each other: records, checks, upgrades, API types
domain      entities, business operations, queries, document format. Pure TypeScript

server/      next to the app: sign-in, saving, history, files, the API for programs (api.md), letting AIs in and answering them. Uses contract and domain only
page-script  next to all of them: what the server puts in front of a private page of Render. Uses nothing else, and nothing uses it
```

A layer may only import from layers below it. `.dependency-cruiser.cjs` defines the exact rules, including
which feature may use which other feature and which folder may import which library. `npm run boundaries`
enforces them, and `npm run boundaries:map` prints the current graph.

**Where does a change go?**

| It is about …                                                        | Then it belongs in …                        |
| -------------------------------------------------------------------- | ------------------------------------------- |
| a rule that must always hold ("deleting a topic keeps its concepts") | `domain/operations`                         |
| a question about the data ("concepts within two steps")              | `domain/queries`                            |
| what the user sees or does                                           | one feature                                 |
| something two features render the same way                           | `shared/ui`, or the owner's `index.ts`      |
| colors, sizes, timings                                               | `shared/styles/tokens.css`, `shared/config` |

## Data flow

```
component ── action ── transact({label}, (tx) => domainOperation(tx, …))     ──► entity store ──► re-render
                                                   │
                                                   ├─► undo history
                                                   └─► persistence queue ─► sync ─► gateway ─► server ─► D1, R2
                                                            │                 │                    │
                                                            │                 │                    └─► history of changes
                                                            │                 └─► other tabs (messages) and computers (they ask)
                                                            ├─► retry with backoff, visible status
                                                            └─► recovery journal in the browser
```

- **All metadata is in memory** (concepts, lines, topics, folders, table views). A personal workspace is a few
  thousand small records, so searching titles, filters and graph traversal run locally and synchronously. Only the
  words inside of texts are searched by the server, which has all of them.
- **Documents, drawings and attachments load on demand** and are cached (`data/content-cache.ts`).
- **Who uses what** is in pages and drawings, which only the server has all of. It says for each of them to which concepts it leads (`server/uses`), and the app keeps that beside the store (`data/leads.ts`, `data/uses.ts`) and counts itself.
- **Writes are optimistic.** `transact` applies a domain operation atomically, notes which records changed, and
  returns immediately. Saving happens afterwards, coalesced per record, in one atomic batch.
- **Undo is generic.** It reverses the changed fields of the changed records, so every operation gets undo for
  free. Fields that were changed again since then are left alone.
- **A failed save never loses work.** Changes stay in memory and are retried. A journal in localStorage brings
  them back after a restart.
- **Nothing that concerns all data is final.** What is replaced is put aside in the same step and can be brought back.
- **Several tabs and computers can work at the same time.** The server only stores what comes from a tab that knows everything
  that was stored before. Otherwise it answers with what is missing, and the tab combines both and tries again. The rules are in
  the README of `src/data`, and the reasons in [decision 0010](decisions/0010-server.md).

## View state

| State                                                                               | Lives in                              | Why                                    |
| ----------------------------------------------------------------------------------- | ------------------------------------- | -------------------------------------- |
| Workspace, folder, table view, page, passage, open drawing, side panel, exploration | URL                                   | reload, back button, new tabs, sharing |
| Folded folders, zoom of drawings, running practice                                  | `createPersistedStore` (localStorage) | belongs to this device                 |
| How long texts are read                                                             | `createPersistedStore` (localStorage) | belongs to this device                 |
| Filter, columns and sorting of a table view                                         | workspace data                        | belongs to the user's knowledge        |
| Highlights, suggestions, selection                                                  | component state                       | temporary by definition                |

What the browser remembers was written by an earlier version of the app, or by a later one after going back. Every key of a
`createPersistedStore` therefore has a check and a fallback, `z.boolean().catch(false)`, and falls back on its own when it is
missing, damaged or unknown. Nothing else is needed for a new key or a new choice. A key that gets another meaning gets another name.

## Errors

An error is either told where the user looks, or it is not caught. Never catch one only to write it into the console, unless
the user loses nothing by it; then a comment says why.

| What fails                                         | What to do                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| An action, in a way that one can expect            | Catch it: `toast({ title: 'X could not be …', description: reasonOf(error) })`, or say it in place                               |
| An action, in a way that nobody has expected       | Nothing. `app/report-failures.ts` tells the user, and the browser keeps the error in its console. A promise needs `void` at most |
| Loading something that is not in memory            | `useLoaded` with `Loading` and `LoadProblem`, which offers another attempt. `shared/hooks/use-pages.ts` does it for long lists   |
| Saving                                             | Nothing. `data` tries again, and the state in the sidebar tells                                                                  |
| Showing a page                                     | Nothing. `app/shell/RouteError.tsx` appears in its place                                                                         |
| Showing something next to the pages, like a dialog | Put an `ErrorBoundary` around it where it is mounted. Without one, an error in it takes the whole app away                       |
| Fetching a part of the app, after an update        | Add new pages to `preloadFeatures` in `app/startup.ts`, which also asks to reload when a part is gone                            |
| A stored record that is not as expected            | Nothing in the interface. The server checks with `contract` what it stores, so what is in memory can be trusted                  |
| The start                                          | A state of `startApp`. The screens for it need nothing that may be the reason, and always offer to download the data             |

`reasonOf` turns whatever was thrown into a sentence, so another sentence can follow it.

## Replacing a part

| Part                  | Known only to                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cloudflare, D1, R2    | `server/`, `tools/data`, `tools/release`, `wrangler.jsonc`, `vite.config.ts`                                                                                                                                 |
| The server as a whole | `data/server`, which implements `DataGateway` (`data/gateway/types.ts`)                                                                                                                                      |
| BlockNote, Excalidraw | `features/documents` with `features/notes`, and `features/drawings/excalidraw`. A page is stored as blocks of our own format. A drawing is stored as Excalidraw writes it, with an SVG that needs no library |
| React Flow            | `features/graph-canvas`, `exploration`, and `mindmap` and `graph` in `features/drawings`. Nodes and positions are plain JSON of our own                                                                      |

All libraries, what they are for and the way out: [libraries.md](libraries.md).

## Performance

- React Compiler memoizes components. Write plain code; do not add `memo` or `useMemo` by habit.
- Tables are virtualized. Menus and cell editors are one shared instance opened at a position, not one per row.
- Canvas and editor are separate chunks, fetched ahead of time when the browser is idle. Excalidraw (2 MB) is only
  fetched when a drawing is opened.
- Dragging and typing update local state. The store is written when the interaction ends or pauses.
- `npm run test:perf` measures the targets; results are in [testing.md](testing.md).
