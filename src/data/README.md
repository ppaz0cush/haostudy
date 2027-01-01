# data

Holds the workspace in memory, saves it on the server in the background, and never loses a change. Features import
from `index.ts` only. Whoever changes data from a feature needs `transact` and nothing else of this page: it is about how saving works inside.

| File                                                     | Responsibility                                                                                                                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity-store.ts`, `indexes.ts`                          | All metadata in memory, and derived lookups such as "questions by concept"                                                                                      |
| `transactions.ts`, `revert.ts`                           | `transact`, `changeText`, undo and redo per scope, and what undoing leaves alone                                                                                |
| `documents.ts`, `drawings.ts`, `attachments.ts`          | Content that is loaded on demand                                                                                                                                |
| `content-cache.ts`, `read-content.ts`                    | Showing content that others may change, and reading it for other purposes                                                                                       |
| `persistence/queue.ts`                                   | What waits to be saved: batches, retries, and what the server refuses                                                                                           |
| `persistence/journal.ts`, `persistence/unsaved-files.ts` | A copy of that in the browser, for crashes                                                                                                                      |
| `sync.ts`                                                | What this tab knows of the server. Saving, catching up, other tabs, repairs                                                                                     |
| `merge.ts`                                               | The rules for combining two versions of a record                                                                                                                |
| `belongings.ts`                                          | What stays with a record whose deletion was overruled                                                                                                           |
| `recovery.ts`, `workspace.ts`                            | Unsaved changes of closed tabs, start, replacing all data                                                                                                       |
| `gateway/types.ts`, `gateway/simulated.ts`               | `DataGateway`, the only contract with the storage, and a wrapper that breaks it                                                                                 |
| `server/`                                                | The gateway for our server: requests, reading, importing                                                                                                        |
| `server/copy.ts`                                         | What this browser remembers of the metadata, so that a start only asks for news                                                                                 |
| `account.ts`                                             | Password, sign-in, keys, and what happens when the session ends                                                                                                 |
| `settings.ts`, `last-backup.ts`                          | What the user has chosen, the same on all computers. Its rule is at the top                                                                                     |
| `new-records.ts`                                         | What new records begin with, only in this browser. The app creates them through it                                                                              |
| `computer.ts`                                            | Backups and updates on the user's computer: asks its program (`tools/computer`)                                                                                 |
| `backup.ts`, `zip.ts`, `rescue.ts`                       | Backup files, also when the app is broken                                                                                                                       |
| `content-summary.ts`, `storage-use.ts`                   | What is in some data, for comparing it, and how much space is used                                                                                              |
| `fit-snapshot.ts`                                        | Makes data from elsewhere follow the rules of the database before it is imported                                                                                |
| `search.ts`                                              | Searching in texts, which only the server has completely. Saves before it asks                                                                                  |
| `items-on-boards.ts`                                     | What is on some boards, for the filter of the search. Loads the drawings among them                                                                             |
| `search-templates.ts`                                    | The saved filters of the search. Each is a setting of its own                                                                                                   |
| `mentions.ts`                                            | What links to a concept or question. Saves before it asks, and says when to ask again                                                                           |
| `history.ts`                                             | Earlier versions of a text or drawing, earlier values, and putting them back                                                                                    |
| `linked-concepts.ts`                                     | Which concepts the drawings of High boards lead to, for "Clean up" in Draft                                                                                     |
| `only-here.ts`                                           | Which concepts of boards are nowhere else. Saves before it asks, and fails instead of missing something                                                         |
| `uses.ts`                                                | Where a concept appears, in Tech and Life, and what is only used on the pages of concepts that are deleted. Counts in memory                                    |
| `leads.ts`                                               | To which concepts texts and drawings lead, as the server has said it. Asks for news after saving, and when others have saved                                    |
| `trash.ts`, `ownerless.ts`                               | What was deleted, texts without an owner, restoring, and deleting for good                                                                                      |
| `ai-activity.ts`                                         | What AIs have done, and taking it back. Saves before it asks, and shows the result                                                                              |
| `publish.ts`                                             | Shows changes and queues them, as one step when something is deleted                                                                                            |
| `render.ts`                                              | The pages of Render. Apart from all others: saved at once, without the queue, and imported directly, not from `index.ts`, so that the workspaces do not load it |

## How a change is saved

1. `transact` applies it in memory and queues it with its `base`, the record as it was before.
2. A moment later it is in the journal. After a pause in typing, everything that waits goes to the server as one batch, together with
   the `position` up to which this tab knows what others have done.
3. The server stores the batch if nothing else was stored since. Otherwise it stores nothing and answers with what the tab has
   missed. `sync.ts` shows that, combines it with the changes that wait (`resolveChange`), and the queue tries again.
4. The other tabs get a message. Other computers ask when their window gets the focus, and every 10 seconds while it is visible.

## Rules

**Changing data**

- Use `transact({ label, scope? }, (tx) => operation(tx, …))`. The label appears in undo messages. Use `boardScope(id)` for what is done
  on a board, so that Ctrl+Z on other boards leaves it alone.
- Use `changeText(label, documentId, edit)` for a change to a text from outside of its editor, such as a heading in the outline or a layer of a diagram. It is a step like all others, and undoing it leaves alone what was written since.
- `undo` and `redo` take one history or several, and then the newest step of all of them. Redo is over in all of them as
  soon as something new happens in one. Something new on a board also ends redo of the general history, which every page shows.
- Steps that are not stored, like hiding a concept while exploring, are kept by the feature. `takeTurn` and `historyTurns` give them their
  place among the others.
- What changes nothing but dates is no step, and does not set new dates either. Pass `restoresDates` when the dates are what the
  user changes, and `undoable: false` when a date is all there is to note, as after writing in a document.
- `mergeKey` extends the last step only while nothing else has changed the same records in between.
- `undo`, `redo` and `undoHandle` return an `UndoResult`. With `done: false` nothing was taken back; `toast` and
  `toastUndo` say so.

**Saving.** Each of these was once a way to lose text. `tabs.test.ts` or `unsaved-work.test.ts` has a scenario for every one of them.

- Whatever changes `position` runs in `persistence.exclusive`. A batch says "I know everything up to there", and that must be true for
  each of its changes.
- A tab knows a change only when it has also loaded the text that it shows or has changed (`loadNeeded`). A document that it has never
  loaded is looked up before the first save (`findUnseen`).
- An answer can get lost. Every change remembers the batches it was sent in, and the server names the batch of everything it has. That is
  how a tab recognizes its own work (`recognizeOwn`), also after a crash. Never compare times or contents for that. A batch keeps its
  name until there is an answer: hundreds of attempts without a connection would push the one that counts out of the list.
- An unsaved change is newer than what is stored. Everything that loads by id asks the queue first.
- Never write a record without its `base`.
- What was combined may contradict itself, for example a concept in a topic that is gone. `repairReferences` in the domain fixes that. The
  server refuses it otherwise.
- The reviews of a question are counted again whenever one of them is still unsaved after combining (`findRated`), and not only when the
  question is. Otherwise a review that was taken back while an answer got lost is counted forever.
- What the server refuses stays unsaved and visible, and does not keep the rest from being saved.
- Every tab holds a lock on its journal. Another one only adopts a journal whose lock is free, or both would save the same text. It is
  forgotten once its changes are in the journal of the new tab. What fits to no workspace stays.
- Times only decide between two real changes, because clocks are set back now and then. When something was really changed is the later
  of `updatedAt`, which the user may have set by hand, and `datesSetAt`.
- An edit that a later one overrules is noted in the history (`noteLost`). That waits like any other change, also for hours.
- `reconcile` is the only place that decides what becomes of a change that meets another version. Catching up asks it, and so does
  recovering what closed tabs left.
- `checkNow` leaves it for later when the server is not reachable. An action that would be wrong without knowing what others have done,
  such as restoring from the trash, uses `checkOrFail`.
- What was written and deleted before it could be saved goes into the trash as it was at last (`last`), because the server has never
  seen it. When only a link was taken from a record, `last` is how it was before, to give the link back.
- A field that keeps its text until it is left tells the app about it (`useUncommittedInput` in `shared`). Otherwise Ctrl+S would claim that
  everything is saved.
- A deletion that was not saved yet gives way to a later edit from elsewhere. Then everything that would have gone with the record stays as well
  (`belongings.ts`), but what the user has written into it does. Once a deletion is saved, it counts, and the record is in the trash.
- What cannot stay because of a deletion that waits gets the same `step`, so that both come back together.

**Replacing everything**

- This tab has one workspace from its address (`SPACE` in `src/shared/config/space.ts`), and asks the API of that one (`API_BASE`). What this browser remembers of every other one than the main one has a name of its own (such as `draft` in `lib/persisted-store.ts`,
  `sync.ts`, `server/copy.ts`), and the journal has the id of the workspace anyway. Whatever else is kept in the browser needs that, too, unless it is the same for all.
- The Wiki has no connections, so nothing may create the kind of connection there that the others always have: the server refuses it, and with it everything that is sent together with it.
- A workspace has an id. After it was replaced, tabs that still show the old one cannot write into the new one. They finish saving into the
  data that was put aside, in the normal way (`finishLate`), and start again. Two states of a workspace must never share an id.
- What a closed tab has left for data that was put aside stays in its journal, and is recovered when the user has brought that data back.
  Do not add it from outside: without all of the data in memory, none of the rules above can be applied. An attempt at that caused half of
  the mistakes that random histories have found.
- An import fills a new workspace, reads everything back, compares it, and only then switches (`server/import.ts`).
- An import that was interrupted goes on, because a large one needs several days on Cloudflare's free plan. The server finds the unfinished
  workspace by `source` and a checksum of all records. So nothing that prepares an import may add a new id or the present time (`fit-snapshot.ts`).
- The server remembers where the data came from (`source`). It names the data and not the way it arrived, so `findEarlierImport` recognizes
  the same data the second time. Give every new kind of import a `source` like that.

**Starting**

- The copy (`server/copy.ts`) only contains what the server has confirmed, together with the position it belongs to. Never write it from
  the store, which contains unsaved changes. It is made from scratch once a day, and deleted when the browser is signed out.

**Content**

- Queue a drawing and its new files in one call, so that none is stored without the other. Only one tab changes a drawing at
  a time (`reserveDrawing`). `fingerprint` is stored with every picture, so it must never change.
- Deleting a concept keeps its document, so that undo and the trash can bring it back. Only deleting for good removes it.
- Deleting for good must not take a text that some tab of this browser still has to save. `trash.ts` finds those by looking for ids in
  the text of the records (`ids-in.ts`), because records can be damaged or of another version.

Changing a stored type needs a migration: [docs/database.md](../../docs/database.md#what-has-to-be-true-after-a-change).

## Tests

`tabs.test.ts` has tabs, computers, crashes and lost answers, and `unsaved-work.test.ts` what is written or deleted before it was saved. The others are named after what they are about. `simulation/simulation.test.ts` lets random histories happen and looks
whether a text got lost: run many of them after every change to saving ([testing](../../docs/testing.md)).

They run against the real server (`testing-server.ts`) with several tabs in one process (`testing-tabs.ts`), on one or more
computers (`testing-computer.ts`). Their connection can be cut, delayed, or lose its answers. A change here needs a test that fails
without it. Messages between tabs take as long as the computer needs, so wait for their effect and never for a fixed time. Only the
simulation has a time of its own (`testing-clock.ts`). `DEBUG=1` shows warnings.

Why it is like this: decisions [0001](../../docs/decisions/0001-local-first-data-layer.md),
[0009](../../docs/decisions/0009-backups-and-updates.md) and [0010](../../docs/decisions/0010-server.md).
