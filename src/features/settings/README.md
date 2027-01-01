# settings

What the user can choose, and what belongs to the whole app: how it works, appearance, topics, kinds of connection, templates, data and backups, access, updates.

- `how-it-works` is the page where the user looks when he has forgotten something, only in Tech and Life. **All of its sentences are in `chapters.tsx`**, and nowhere else. What the app knows itself (fields, types, statuses,
  kinds of drawing, blocks, what a filter can ask, the orders of practice and their days, shortcuts) comes from the lists that the app uses (`from-the-app.tsx`), so only its meaning is written down. What is new there has no meaning until
  somebody writes one; for a status, for what a field can hold and for an order of practice, the compiler asks for it. `WordsPicture` places the arrows itself: a new word needs a place in `PLACES`.
- `AppearanceSettings` edits `shared/preferences`. A new preference needs its choices there and a row here. It is then the same on all
  computers and part of every backup (`src/data/settings.ts`).
- `TopicSettings` and `ConnectionSettings` manage topics and kinds of connection. Both are workspace data, but the server keeps
  the kinds [the same in Main and Draft](../../../docs/decisions/0021-shared-kinds.md), and the page says so.
- In Tech and Life, `TopicTreeSettings` has the topics as a tree, and `FieldSettings` the types and the fields of the user. What they do is in `features/fields`.
- The section Search is `features/search`: the templates of its filters.
- The section Templates is `features/templates`. It has a second part in its address, for the template that is open.
- `DataSettings` shows how much is stored, leads to the trash (`features/history`), and replaces the workspace. `StorageUse` shows how much space is
  left. `BackupSettings` downloads and restores backups. `EarlierData` lists everything that was replaced.
- `ImportDialog` compares a backup with the current data before it replaces anything, and warns when the same
  was restored before (`findEarlierImport` in `src/data/workspace.ts`).
- **Whatever replaces the workspace goes through `replaceData`.** It blocks the app meanwhile, because a change made then would not be
  in the new data, and says that nothing has changed when it fails.
- A button that opens a dialog after some work must not be `disabled` meanwhile: it would lose the focus, and the dialog could not give it
  back. Use `aria-busy` and ignore the second click.
- `DailyBackup` and `UpdateSettings` show what the program around the app does on the user's computer (`tools/computer`), and are not there in a
  published app. `UpdateNotice` says in the sidebar that there is a new version. `SidebarNote` is the look of both notices there.
- `BackupReminder` is shown in the sidebar, as an icon while that is collapsed, also when the backup of today has failed. `src/data/last-backup.ts` notes when the first change
  was made that is in no backup.
- `DeveloperSettings` makes the server look slow or out of reach, in this browser only.
- The page itself shows the running version (`shared/config/build-info.ts`).
- `ShortcutList` is generated from the shortcut registry and also shown by the help dialog.

Tests: `BackupReminder.test.tsx`, `UpdateSettings.test.tsx`, `tests/e2e/own-computer.spec.ts`, `tests/e2e/settings.spec.ts`, `tests/e2e/persistence.spec.ts`.
