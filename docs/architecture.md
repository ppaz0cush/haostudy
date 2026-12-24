# Architecture

HaoStudy is a single-page React app. There is no server yet: all data lives in the browser's IndexedDB
behind a small gateway that a REST API can replace later.

## Layers

```
app         composition root: router, shell, side panel, command palette, startup
features/*  one folder per capability: UI and view state
navigation  URL builders and side-panel state shared by all features
data        in-memory store, transactions, undo, persistence, documents, backup
shared      design system (ui), generic hooks and helpers, preferences
domain      entities, business operations, queries, document format. Pure TypeScript
```

A layer may only import from layers below it. `.dependency-cruiser.cjs` defines the exact rules, including
which feature may use which other feature and which folder may import which library; `npm run boundaries`
enforces them and `npm run boundaries:map` prints the current graph.

**Where does a change go?** A rule about the data ("deleting a concept keeps its questions") belongs in
`domain/operations`. A question about the data ("concepts within two hops") belongs in `domain/queries`.
Everything the user sees belongs to one feature. Something two features render the same way belongs in
`shared/ui`, or in the public `index.ts` of the feature that owns it.

## Data flow

```
component ── transact({label, scope}, tx => domainOperation(tx, …)) ──► entity store ──► re-render
                                                   │
                                                   ├─► undo history (per scope)
                                                   └─► persistence queue ─► gateway ─► IndexedDB
                                                            │                 (or REST later)
                                                            ├─► retry with backoff, visible status
                                                            ├─► recovery journal in localStorage
                                                            └─► BroadcastChannel ─► other tabs
```

- **All metadata is in memory** (concepts, relationships, boards, questions…). A personal workspace is a few
  thousand small records, so search, filters and graph traversal run locally and synchronously.
- **Documents and attachments load on demand** and are cached (`data/documents.ts`).
- **Writes are optimistic.** `transact` applies a domain operation atomically, records which records changed,
  and returns immediately. Persistence happens afterwards, coalesced per record, in one atomic batch.
- **Undo is generic.** It reverses the changed fields of the changed records, so every operation gets undo for
  free. Each board has its own history (`board:<id>`); other actions offer Undo in their toast.
- **A failed save never loses work.** Changes stay in memory and are retried; they are also written to a journal
  in localStorage, which is replayed on the next start.
- **Several tabs stay in sync.** After saving, a tab broadcasts the changed records to the others.

## Replacing the backend

Implement `DataGateway` (`data/gateway/types.ts`, five methods) with `fetch` and pass it to
`startWorkspace` in `app/startup.ts`. Features, undo, retry and caching do not change.

## Changing the data model

1. Change the entity in `domain/entities` and the matching schema in `data/schemas.ts` (the compiler checks
   that they agree).
2. Add a migration in `data/migrations.ts`. The same function upgrades IndexedDB and old backup files.
3. Add a test with a record in the old shape.

## Performance choices

- React Compiler memoizes components; write plain code and do not add `memo`/`useMemo` by habit.
- Tables are virtualized. Menus and cell editors are one shared instance opened at a position, not one per row.
- The board (React Flow) and editor (BlockNote) are separate chunks, prefetched when the browser is idle.
- Dragging and typing update local state; the store is written when the interaction ends or pauses.
