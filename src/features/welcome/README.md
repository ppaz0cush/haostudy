# welcome

The first screen of a server that has no data yet. `sources.ts` has the places where data can come from: this browser, a backup, nothing,
or the demo content.

- Everything is copied, never moved. What versions until December 2026 have stored in the browser stays there.
- Later, the same is in Settings (`src/features/settings/BrowserDataSettings.tsx`). Both show the progress with `ProgressDialog`.
- A tab can stay here while another one begins. It opens that data as soon as the user returns to it, and never begins a second time:
  that would put aside what was written since.
- What had to be corrected or left out is shown before the app opens.

Tests: `tests/e2e/start.spec.ts`, and `src/data/legacy/browser-data.test.ts` for the data itself.
