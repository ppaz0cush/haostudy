# navigation

How features link to each other without importing each other.

- `routes.ts` builds every internal URL. URLs contain ids, never titles, so links stay valid.
- `address.ts` is for what leaves the router. All paths in the app and in texts are those of the present workspace, such as `/concepts/cpt_1`, and the router puts `/main` or the name of another one in front by itself. A new tab, the clipboard and an
  `href` that is no `Link` need `hrefOf`, and `pathOf` reads such an address, also one from before `/main` ([why](../../docs/decisions/0019-main-has-an-address.md)). Never write one of these yourself: `src/domain/spaces.ts` knows them.
- `peek.ts` is the side panel. Its content is part of the URL (`?peek=concept:<id>`), which is why it
  survives a reload, works with the back button, and leaves the page behind it alone.
- `passage.ts` is about a block of a text as part of an address: `/concepts/<id>#<block>` for the page, `?peek=concept:<id>:<block>`
  for the panel. `routes` and `peekHref` take the block, and `usePagePassage` and `usePeek` say where to go. Requests are
  counted, because choosing the same passage again does not change the address. A passage of the text that is the page itself is
  shown there, and not in the panel. `features/documents` scrolls to it.
- `open-concept.ts` opens a concept from everywhere, also where no hook can be used: `openConcept(id, { show: 'beside' | 'full', blockId, drawingId })`. `goTo` does the same for any other page. The shell connects both with the
  router (`useConnectedRouter`). In Tech and Life, a drawing on the full screen is part of the address of its page (`?drawing=<id>`, `usePageDrawing`).
- `PeekLink` opens the panel on click and the full page with Ctrl+click.
- `setPeekList` tells the panel which list it came from, for stepping with Alt+Up and Alt+Down.

What is expected of a new page: [docs/ux.md](../../docs/ux.md#what-everything-new-has).
