# settings

- `AppearanceSettings` edits `shared/preferences`. A new preference needs a default there and a row here.
- `TopicSettings` and `ConnectionSettings` manage topics and kinds of connection. Both are workspace data.
- `DataSettings` downloads and restores backups, replaces the workspace, and cleans up unused documents.
  Replacing keeps the previous data aside (`data/workspace.ts`), so it can always be brought back.
- `AiAccessSettings` switches AI access on and copies the configuration for assistants (`features/ai-access`).
- `DeveloperSettings` simulates slow and failing storage.
- The page itself shows the running version (`shared/config/build-info.ts`).
- `ShortcutList` is generated from the shortcut registry and also shown by the help dialog.

Tests: `tests/e2e/settings.spec.ts`, `tests/e2e/persistence.spec.ts`.
