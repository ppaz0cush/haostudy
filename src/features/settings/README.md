# settings

- `AppearanceSettings` edits `shared/preferences`. A new preference needs a default there and a row here.
- `TopicSettings` and `ConnectionSettings` manage topics and kinds of connection. Both are workspace data.
- `DataSettings` shows how much is stored, cleans up unused documents, and replaces the workspace. `BackupSettings` downloads and
  restores backups. `EarlierData` lists everything that was replaced or copied before an update.
- `BackupReminder` is shown in the sidebar. `last-backup.ts` notes when the first change was made that is in no backup.
- `AiAccessSettings` switches AI access on and copies the configuration for assistants (`features/ai-access`).
- `DeveloperSettings` simulates slow and failing storage.
- The page itself shows the running version (`shared/config/build-info.ts`).
- `ShortcutList` is generated from the shortcut registry and also shown by the help dialog.

Tests: `BackupReminder.test.tsx`, `tests/e2e/settings.spec.ts`, `tests/e2e/persistence.spec.ts`.
