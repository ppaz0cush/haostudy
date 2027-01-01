# settings

What the user can choose, and what belongs to the whole app: how it works, appearance, topics, fields, kinds of line, data and backups, access, shortcuts. `SettingsPage` has the sections in their order.

- `how-it-works` is the page where the user looks when he has forgotten something. **All of its sentences are in `chapters.tsx`**, and nowhere else. What the app knows itself (fields, types, statuses,
  kinds of drawing, blocks, what a filter can ask, the orders of practice and their days, shortcuts) comes from the lists that the app uses (`from-the-app.tsx`), so only its meaning is written down. What is new there has no meaning until
  somebody writes one; for a status, for what a field can hold and for an order of practice, the compiler asks for it. `WordsPicture` places the arrows itself: a new word needs a place in `PLACES`.
- `AppearanceSettings` edits `shared/preferences`. A new preference needs its choices there and a row here. It is then the same on all
  computers and part of every backup (`src/data/settings.ts`).
- `TopicTreeSettings` has the topics as a tree, and `FieldSettings` the types and the fields of the user, in an order that he can change. What they do is in `features/fields`. `ConnectionSettings` has the kinds of line,
  [the same in Tech and Life](../../../docs/decisions/0026-shared-kinds.md), and the page says so. Before one with lines is deleted, it asks the server how many the other workspace has.
- `DataSettings` shows how much is stored, leads to the trash (`features/history`), and replaces the workspace. `StorageUse` shows how much space is
  left. `BackupSettings` downloads and restores backups. `EarlierData` lists everything that was replaced.
- `ImportDialog` compares a backup with the current data before it replaces anything, and warns when the same
  was restored before (`findEarlierImport` in `src/data/workspace.ts`).
- **Whatever replaces the workspace goes through `replaceData`.** It blocks the app meanwhile, because a change made then would not be
  in the new data, and says that nothing has changed when it fails.
- A button that opens a dialog after some work must not be `disabled` meanwhile: it would lose the focus, and the dialog could not give it
  back. Use `aria-busy` and ignore the second click.
- `BackupReminder` appears in the sidebar when work of more than a week is in no backup. `src/data/last-backup.ts` notes when the first change was made that is in none. `SidebarNote` is its look.
- The page itself shows the running version (`shared/config/build-info.ts`).
- `ShortcutList` is generated from the shortcut registry and also shown by the help dialog.
