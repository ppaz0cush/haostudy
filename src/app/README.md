# app

Puts the features together. Nothing imports from here.

- `../main.tsx` is the beginning. Render has one of its own, `../render.tsx` with `render/RenderRoot.tsx`: it is another page (`render.html`), starts nothing of the workspaces, and is not in the router. `../reader.tsx` with `reader/` is the page that strangers get for a concept that is shared (`reader.html`): it knows only what the server has put
  into it ([decision 0027](../../docs/decisions/0027-sharing.md)), and is built on its own (`readerPlugin` in `vite.config.ts`). For the address `/connect` it shows only the page on which the user lets an AI in (`features/connect`).
- `Root.tsx` shows what comes before the app: signing in, choosing a password, the first data, or an error. `startup.ts` finds out
  which, and connects the server.
- `old-addresses.ts` leads from an address without a workspace, such as `/concepts/<id>`, to the same place in Tech. `/main` and `/wiki` with everything below them lead to the beginning of Tech, and `/draft` to that of
  Life. It has to stay for ever ([decision 0019](../../docs/decisions/0019-main-has-an-address.md)).
- `router.tsx` maps URLs to pages; each feature's pages are a separate chunk. `startup.ts` fetches all of them ahead of time, and
  asks to reload when a part is missing because the app was updated.
- `report-failures.ts` tells the user about errors that nobody has caught ([Errors](../../docs/architecture.md#errors)), but not
  about those that React has repaired on its own.
- `plugged-in.ts` has what the features of Tech and Life bring for each other, such as entries of “+ New” ([all of them](../features/README.md#what-is-plugged-in)).
- `shell/` is the frame: sidebar, side panel, save state, app-wide shortcuts. `pages.ts` lists the pages for sidebar, command palette and shortcuts, and `commands.ts` has everything that can be done from everywhere, such as
  “New mindmap”, “Practice …” and “Explore …” for the concept that is open. `StartupError.tsx` and `RouteError.tsx` appear when something is broken. They must not need what may be the reason, and always offer to download the
  data (`RescueButton.tsx`).
- `shell/switch-workspace.ts` goes to the other workspace and to [Render](../../docs/decisions/0020-render.md), and `WorkspaceSwitcher.tsx` shows all three in a menu. That loads the page anew, which ends whatever is still on
  its way, such as an image that is being downloaded: whoever starts something like that says so (`finishBeforeLeaving` in `shared/lib/unfinished.ts`). Both workspaces have the same pages, and only Tech has practice
  (`pagesOf` in `router.tsx`).
- `command-palette/` searches and runs commands. Names are in memory and appear at once (`results.ts`). Texts are searched by the server (`text-search.ts`) and arrive later, so they come last, and nothing that was seen moves. A
  result says where the words are, such as “Note on …” or “In the mindmap”. Every concept also has a button for its exploration (`explore` of a `Result`). `FilterRow.tsx` has the filters (`features/search`).

`features/drawings` puts its canvas on top of the shell, which is `inert` meanwhile.

The side panel (`shell/PeekPanel.tsx`) shows a concept by rendering the panel that `features/concepts` exports.
