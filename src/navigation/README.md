# navigation

How features link to each other without importing each other.

- `routes.ts` builds every internal URL. URLs contain ids, never titles, so links stay valid.
- `peek.ts` is the side panel. Its content is part of the URL (`?peek=concept:<id>`), which is why it
  survives a reload, works with the back button, and leaves the page behind it alone.
- `passage.ts` is about a block of a text as part of an address: `/concepts/<id>#<block>` for the page, `?peek=concept:<id>:<block>`
  for the panel. `routes` and `peekHref` take the block, and `usePagePassage` and `usePeek` say where to go. Requests are
  counted, because choosing the same passage again does not change the address. A passage of the text that is the page itself is
  shown there, and not in the panel. `features/documents` scrolls to it.
- `PeekLink` opens the panel on click and the full page with Ctrl+click.
- `setPeekList` tells the panel which list it came from, for stepping with Alt+Up and Alt+Down.

A new page needs a builder in `routes.ts`, a route in `src/app/router.tsx`, and an export in the feature's
`pages.ts`.
