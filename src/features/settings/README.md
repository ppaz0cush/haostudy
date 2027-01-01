# settings

What the user can choose, and what belongs to the whole app: how it works, appearance, topics, fields, kinds of line, data and backups, access, shortcuts. `SettingsPage` has the sections in their order.

- `how-it-works` is the page where the user looks something up that he has forgotten, and finds it within seconds. It is no lesson. **It stays short,** about 600 words besides the diagram and six headings: whoever adds a line
  looks for one that can go, and `HowItWorks.test.tsx` counts. **All of its sentences are in `chapters.tsx`**, and nowhere else. What the app knows itself (statuses, kinds of drawing, when something comes back in practice, keys)
  comes from the lists that the app uses (`from-the-app.tsx`), so only its meaning is written down. Everything that is looked up has the same look (`Pairs`). `WordsPicture` is the diagram: it places the arrows itself, and a new
  word needs a place in `PLACES`. A chapter that goes leaves its address to another one (`formerly`).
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
