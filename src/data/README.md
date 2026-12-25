# data

Holds the workspace in memory, saves it in the background, and never loses a change. Features import
from `index.ts` only.

| File                                             | Responsibility                                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| `entity-store.ts`, `indexes.ts`                  | All metadata in memory, and derived lookups such as "questions by concept" |
| `transactions.ts`                                | `transact`, undo and redo per scope                                        |
| `revert.ts`                                      | What undoing a step changes, and what it leaves alone                      |
| `documents.ts`, `drawings.ts`, `attachments.ts`  | Content that is loaded on demand                                           |
| `content-cache.ts`                               | Loading, caching and outside changes, the same for documents and drawings  |
| `persistence/queue.ts`, `persistence/journal.ts` | Coalesced atomic writes, retries, and the recovery copy in localStorage    |
| `gateway/types.ts`                               | `DataGateway`, the only contract with the storage                          |
| `gateway/indexeddb.ts`, `gateway/simulated.ts`   | The browser's database, and a wrapper that delays or breaks it for testing |
| `gateway/database.ts`                            | Opening it: upgrades it, copies it before that, and refuses newer data     |
| `gateway/kept-workspaces.ts`                     | Earlier data that can be brought back                                      |
| `merge.ts`, `tab-sync.ts`                        | Combining concurrent changes, and showing what other tabs saved            |
| `workspace.ts`                                   | Start, recovery, replacing all data                                        |
| `backup.ts`, `zip.ts`                            | Backup files, which are ZIP archives                                       |
| `rescue.ts`                                      | Downloads everything when the app cannot start                             |
| `schemas.ts`, `migrations.ts`                    | Validation of imported data; upgrades of stored data and old backups       |
| `cleanup.ts`                                     | Deletes documents, drawings and files that nothing refers to, on request   |

`read-content.ts` reads content for other purposes than showing it, past the cache.

## How a change is saved

1. `transact` applies it in memory and queues it with its `base`, the record as it was before.
2. A moment later the queue hands everything that waits to the gateway as one batch.
3. The gateway reads the stored records and calls `resolveChange` **inside the write transaction**. If another tab
   changed the same record, both changes are combined: field by field, and block by block in documents. Drawings cannot
   be combined; the later one counts and the other is kept in `conflicts`.
4. The result comes back with a `revision`. This tab shows it if it differs, and tells the other tabs.

A message about a record that is just being saved waits until step 4 (`postponed` in `tab-sync.ts`). Until then nobody here knows whether
the other version contains the own change already, and combining both would keep the same text twice.

## Rules

- Change data with `transact({ label, scope? }, (tx) => operation(tx, …))`. The label appears in undo
  messages. Use `boardScope(id)` for what is done on a board, so that Ctrl+Z on other boards leaves it alone.
- `undo` and `redo` take one history or several, and then the newest step of all of them. Redo is over in all of them as
  soon as something new happens in one. Something new on a board also ends redo of the general history, which every page shows.
- What changes nothing but dates is no step, and does not set new dates either. Pass `restoresDates` when the dates are what the
  user changes, and `undoable: false` when a date is all there is to note, as after writing in a document.
- `mergeKey` extends the last step only while nothing else has changed the same records in between.
- `undo`, `redo` and `undoHandle` return an `UndoResult`. With `done: false` nothing was taken back; `toast` and
  `toastUndo` say so.
- An unsaved change is newer than what is stored. Everything that loads by id asks the queue first.
- Never write a record without its `base`, and never compare versions outside of the transaction. That is how
  changes of another tab get lost.
- A workspace has an id. After it was replaced, tabs that still show the old one cannot write any more; what they
  had not saved is added to the data that was put aside. Messages between tabs carry the id, too. Two states of a workspace must
  never share an id.
- What was put aside is never changed. Late changes are stored beside it and applied when it is brought back.
- A copy from before an update is made without files, which never change. They are looked up when it is brought back
  (`findFiles`), `cleanup.ts` leaves them alone, and deleting another copy leaves them to it (`kept-files:<id>`).
- Inside of a Dexie transaction, only await requests, and do not let several async functions end one after the other. Dexie loses
  the transaction otherwise ("committed too early").
- The journal is only forgotten once its changes are stored. What fits to no workspace stays in it.
- `updatedAt` is what the user sees and may have been set by hand. When something was really changed is the later of
  `updatedAt` and `datesSetAt`.
- Recognize a stored version by its `fingerprint`, not by `updatedAt`: a merged record can carry the same time. Times only decide
  between two real changes, because clocks are set back now and then.
- Queue a drawing and its new files in one call, so that none is stored without the other. Only one tab changes a drawing at
  a time (`reserveDrawing`).
- What must not be deleted is found by looking for ids in the text of the records (`ids-in.ts`), because records can be damaged or of
  another version.
- Deleting a concept keeps its document, so that undo stays simple. `cleanup.ts` removes it later, and only when no other
  tab is open (`TAB_LOCK`), because that tab could still undo the deletion.
- Changing a stored type needs a migration. Follow `.agents/skills/change-data-model`.

Tests: `drawings.test.ts`, `tabs.test.ts` (several tabs, closing, replacing), `workspace.test.ts` (restart, backup),
`kept-workspaces.test.ts` (bringing back, upgrades), `earlier-versions.test.ts` (data of every version so far), `rescue.test.ts`,
`zip.test.ts`, `transactions.test.ts` (undo), `revert.test.ts` (undo after something else has changed), `persistence/queue.test.ts` (retry, coalescing), `merge.test.ts`.
`testing-tabs.ts` opens several tabs in one test. A change here needs a test that fails without it. Messages between tabs take as
long as the computer needs, so wait for their effect and never for a fixed time.

Why it is like this: [decision 0001](../../docs/decisions/0001-local-first-data-layer.md) and
[0009](../../docs/decisions/0009-backups-and-updates.md).
