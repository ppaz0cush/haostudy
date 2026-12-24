# data

Holds the workspace in memory, saves it in the background, and never loses a change. Features import
from `index.ts` only.

| File                                 | Responsibility                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `entity-store.ts`, `indexes.ts`      | All metadata in memory, and derived lookups such as "questions by concept"        |
| `transactions.ts`                    | `transact`, undo and redo per scope                                               |
| `documents.ts`, `attachments.ts`     | Content that is loaded on demand and cached                                       |
| `persistence/queue.ts`, `journal.ts` | Coalesced atomic writes, retries, and the recovery copy in localStorage           |
| `gateway/`                           | `DataGateway`, the only code that knows where data lives; IndexedDB and simulator |
| `merge.ts`, `tab-sync.ts`            | Field-level merging of concurrent changes, and keeping tabs consistent            |
| `workspace.ts`, `backup.ts`          | Start, recovery, replacing all data; backup files                                 |
| `schemas.ts`, `migrations.ts`        | Validation of imported data; upgrades of stored data and old backups              |
| `cleanup.ts`                         | Deletes documents and files that nothing refers to, on request                    |

## Rules

- Change data with `transact({ label, scope? }, (tx) => operation(tx, …))`. The label appears in undo
  messages. Use `boardScope(id)` for anything that is undone with Ctrl+Z on a board.
- An unsaved change is newer than what is stored. Everything that loads by id asks the queue first.
- Deleting a concept keeps its document, so that undo stays simple. `cleanup.ts` removes it later.
- Changing a stored type needs a migration. Follow `.agents/skills/change-data-model`.
- Tests: `queue.test.ts` (retry, coalescing), `transactions.test.ts` (undo), `workspace.test.ts`
  (restart, recovery, backup, tabs).
