# settings

- `AppearanceSettings` edits `shared/preferences`. A new preference needs its choices there and a row here. It is then the same on all
  computers and part of every backup (`src/data/settings.ts`).
- `TopicSettings` and `ConnectionSettings` manage topics and kinds of connection. Both are workspace data.
- `DataSettings` shows how much is stored, cleans up unused documents, and replaces the workspace. `BackupSettings` downloads and
  restores backups. `EarlierData` lists everything that was replaced.
- `BackupReminder` is shown in the sidebar. `src/data/last-backup.ts` notes when the first change was made that is in no backup.
- `AiAccessSettings` switches AI access on and copies the configuration for assistants (`features/ai-access`).
- `DeveloperSettings` simulates a slow and failing server.
- The page itself shows the running version (`shared/config/build-info.ts`).
- `ShortcutList` is generated from the shortcut registry and also shown by the help dialog.

Tests: `BackupReminder.test.tsx`, `tests/e2e/settings.spec.ts`, `tests/e2e/persistence.spec.ts`.
