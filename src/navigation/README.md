# navigation

How features link to each other without importing each other.

- `routes.ts` builds every internal URL. URLs contain ids, never titles, so links stay valid.
- `peek.ts` is the side panel. Its content is part of the URL (`?peek=concept:<id>`), which is why it
  survives a reload, works with the back button, and leaves the page behind it alone.
- `PeekLink` opens the panel on click and the full page with Ctrl+click.
- `setPeekList` tells the panel which list it came from, for stepping with Alt+Up and Alt+Down.

A new page needs a builder in `routes.ts`, a route in `src/app/router.tsx`, and an export in the feature's
`pages.ts`.
