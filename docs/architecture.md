# Architecture

HaoStudy is a single-page React app with a small server: one Cloudflare Worker with a database (D1) and a store for
files (R2). Locally, both run on the user's computer in the same runtime. Why things are the way they are is recorded in
[decisions](decisions/).

## Layers

```
app         composition root: router, shell, side panel, command palette, startup
features/*  one folder per capability: UI and view state
navigation  URL builders and side-panel state shared by all features
data        in-memory store, transactions, undo, saving on the server, documents, backup
shared      design system (ui), generic hooks and helpers, preferences
contract    what app and server say to each other: records, checks, upgrades, API types
domain      entities, business operations, queries, document format. Pure TypeScript

server/     next to the app: sign-in, saving, history, files, the API for programs (api.md). Uses contract and domain only
```

A layer may only import from layers below it. `.dependency-cruiser.cjs` defines the exact rules, including
which feature may use which other feature and which folder may import which library. `npm run boundaries`
enforces them, and `npm run boundaries:map` prints the current graph.

Next to the app, `mcp/` is a small plugin of the Vite server. It passes calls of AI assistants to an open tab, where
`features/ai-access` answers them. It holds no data ([decision](decisions/0008-ai-access.md)).

**Where does a change go?**

| It is about …                                                           | Then it belongs in …                        |
| ----------------------------------------------------------------------- | ------------------------------------------- |
| a rule that must always hold ("deleting a concept keeps its questions") | `domain/operations`                         |
| a question about the data ("concepts within two steps")                 | `domain/queries`                            |
| what the user sees or does                                              | one feature                                 |
| something two features render the same way                              | `shared/ui`, or the owner's `index.ts`      |
| colors, sizes, timings                                                  | `shared/styles/tokens.css`, `shared/config` |

## Data flow

```
component ── action ── transact({label, scope}, tx => domainOperation(tx, …)) ──► entity store ──► re-render
                                                   │
                                                   ├─► undo history (per scope)
                                                   └─► persistence queue ─► sync ─► gateway ─► server ─► D1, R2
                                                            │                 │                    │
                                                            │                 │                    └─► history of changes
                                                            │                 └─► other tabs (messages) and computers (they ask)
                                                            ├─► retry with backoff, visible status
                                                            └─► recovery journal in the browser
```

- **All metadata is in memory** (concepts, relationships, boards, questions). A personal workspace is a few
  thousand small records, so search, filters and graph traversal run locally and synchronously.
- **Documents, drawings and attachments load on demand** and are cached (`data/content-cache.ts`).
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

| State                                       | Lives in                              | Why                                    |
| ------------------------------------------- | ------------------------------------- | -------------------------------------- |
| Current page, side panel, exploration       | URL                                   | reload, back button, new tabs, sharing |
| Filters, column layout, board zoom, session | `createPersistedStore` (localStorage) | belongs to this device                 |
| Saved views                                 | workspace data                        | belongs to the user's knowledge        |
| Highlights, suggestions, selection          | component state                       | temporary by definition                |

## Replacing a part

| Part                  | Known only to                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare, D1, R2    | `server/`, `wrangler.jsonc`, `vite.config.ts`                                                                                |
| The server as a whole | `data/server`, which implements `DataGateway` (`data/gateway/types.ts`)                                                      |
| BlockNote, Excalidraw | `features/documents` and `features/drawings`. A drawing is stored as Excalidraw writes it, with an SVG that needs no library |
| React Flow            | `features/graph-canvas`, `boards` and `exploration`. Nodes and positions are plain records                                   |

All libraries, what they are for and the way out: [libraries.md](libraries.md).

## Performance

- React Compiler memoizes components. Write plain code; do not add `memo` or `useMemo` by habit.
- Tables are virtualized. Menus and cell editors are one shared instance opened at a position, not one per row.
- Canvas and editor are separate chunks, fetched ahead of time when the browser is idle. Excalidraw (2 MB) is only
  fetched when a drawing is opened.
- Dragging and typing update local state. The store is written when the interaction ends or pauses.
- `npm run test:perf` measures the targets; results are in [testing.md](testing.md).
