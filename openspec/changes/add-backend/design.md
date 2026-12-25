# Design

Numbers were measured on 2026-12-25 with the demo workspace: 1.9 MB of metadata (7,700 records) and 1,163 documents
(1.9 MB, the largest 18 KB). An independent review reproduced several ways to lose text in the first draft; the rules marked
with (!) prevent them.

## Overview

```
browser: store ─ queue ─ server gateway ──HTTP──► Worker: auth ─ routes ─ services ─► D1 (records)
            │      └─ journal (unsaved)                                        └────► R2 (files, by SHA-256)
            └─ other tabs (BroadcastChannel), other computers (asks for changes)
```

`src/contract` holds what both sides must agree on: record schemas, upgrades of old data, API types, error codes.
`src/domain` runs on both sides.

## Limits of Cloudflare Free that shape the design

| Limit                                             | Consequence                                                                                                                            |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 10 ms CPU per request                             | SQL builds and splits the JSON. The text of documents and drawings is passed on without parsing it. The browser stretches the password |
| 100,000 written rows a day                        | Saves are combined. Link rows are written only when they differ                                                                        |
| 2 MB per row, parameter and string                | A record may have 1.9 MB. Larger ones are refused with a message                                                                       |
| 500 MB per database                               | Old versions are compressed and thinned out                                                                                            |
| No interactive transactions, only `batch()`       | Optimistic locking with a revision                                                                                                     |
| `ON DELETE CASCADE` fires when a table is rebuilt | No cascades anywhere. The application deletes explicitly                                                                               |

## Saving

A workspace has a **revision** that grows by one with every batch, and a **head**, the id of the latest batch. A tab knows both and
has everything up to there.

1. The tab sends its changes together with the revision and head it knows, a new batch id, and the version of the data format.
2. Nobody else has written since: one atomic batch raises the revision, writes the change log, and writes the records. Its first
   statement fails when the workspace has moved on, which undoes the whole batch.
3. Somebody has: nothing is written, and the answer contains everything since the revision that the tab knows. The tab shows it, merges
   its unsaved changes with the rules it has had all along (`resolveChange`), makes them fit to what was deleted, and starts again at 1.

- (!) Merging happens in the queue and never hidden in the gateway. Otherwise a lost answer would double or lose text.
- (!) An unsaved change remembers the batches it was sent in, and so does the journal. When the server names one of these batches as the
  author of a version, the tab recognizes its own work, also after a crash, and for deletions.
- (!) A head that the server does not know means that the database was set back, for example with Time Travel. The tab reloads
  everything and merges what it had not saved.
- (!) A tab only counts as up to date when it has also fetched the changed documents that it shows or has changed.
- Foreign keys make sure that nothing refers to what does not exist. The server never repairs what it gets.
- (!) A record that is refused stays unsaved and visible, and does not keep the others from being saved.

## Before something is saved

Unsaved changes are written to localStorage a moment after they were made, and unsaved files to IndexedDB. (!) Each tab locks its own
journal, so that a second tab only recovers what a closed one has left. Saves are combined for up to eight seconds while typing.

## Workspaces

Every table has a `workspace_id`. Exactly one workspace is current. Replacing all data means filling a new workspace, checking it by
reading everything back, and switching. The one before stays until the user deletes it. An import that fails half-way changes nothing.

(!) Topics refer to concepts and the other way round, so an import sends all records first and their lists afterwards. What the old
database allowed and this one does not, is repaired in the browser before the upload, and the user is told.

## History

`changes` records every change with the record as it was before, who made it and when. It answers "what is new since revision N", and is the
trash. (!) It also keeps the version of a user whose edit lost against a later one. The text of documents and drawings goes to
`content_versions`, compressed: before an editing session, every ten minutes during one, and always before somebody else (such as an AI
agent) writes. Versions are thinned out with age.

(!) Files are never deleted automatically. A maintenance command removes those that nothing has used for 30 days.

## Sign-in

The browser derives a key from the password (PBKDF2-SHA-256, 600,000 rounds, about 50 ms of CPU, which the server cannot
afford). The server stores only a hash of that key. Whoever steals the database still needs the 600,000 rounds for each guess.
Sessions are random tokens, stored as hashes, in an HttpOnly SameSite cookie. Agents and scripts use named keys that can be
revoked.

## AI agents

They get endpoints for concepts, questions, boards, documents and so on. Those run the same domain operations as the app, on the records
that an operation needs, and save like everybody else.

## Changed from the user's suggestions

- **No Drizzle.** Writes are bulk SQL over JSON, which its query builder does not cover. The migrations it generates rebuild
  tables with `foreign_keys=OFF`, which D1 ignores. `drizzle-kit` also brings packages with known vulnerabilities. Migrations
  are plain SQL files, applied by Wrangler, and a test compares them with the code.
- **No TanStack Query, no shadcn/ui.** Decisions 0001 and 0002 still hold.
- **Cloudflare's Vite plugin in version 1.** Version 2 needs another configuration file, which is in beta, and the new `cf`
  tool cannot export databases yet.
