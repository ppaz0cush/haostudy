# app

Puts the features together. Nothing imports from here.

- `../main.tsx` is the beginning. Render has one of its own, `../render.tsx` with `render/RenderRoot.tsx`: it is another page (`render.html`), starts nothing of the workspaces, and is not in the router. For the address `/connect` it shows only the page on which the user lets an AI in (`features/connect`).
- `Root.tsx` shows what comes before the app: signing in, choosing a password, the first data, or an error. `startup.ts` finds out
  which, and connects the server.
- `old-addresses.ts` leads from an address without a workspace, `/boards`, to the same place under `/main`. It has to stay for ever
  ([decision 0019](../../docs/decisions/0019-main-has-an-address.md)).
- `router.tsx` maps URLs to pages; each feature's pages are a separate chunk. `startup.ts` fetches all of them ahead of time, and
  asks to reload when a part is missing because the app was updated.
- `report-failures.ts` tells the user about errors that nobody has caught ([Errors](../../docs/architecture.md#errors)), but not
  about those that React has repaired on its own.
- `plugged-in.ts` has what the features of Tech and Life bring for each other, such as entries of “+ New” ([all of them](../features/README.md#what-is-plugged-in)).
- `shell/` is the frame: sidebar, side panel, save state, app-wide shortcuts. `pages.ts` lists the pages for sidebar, command
  palette and shortcuts, and `commands.ts` what else can be done from everywhere, with `commands-in-new.ts` for Tech and Life. `StartupError.tsx` and `RouteError.tsx` appear when
  something is broken. They must not need what may be the reason, and always offer to download the data (`RescueButton.tsx`).
- `shell/switch-workspace.ts` goes to another workspace ([Draft](../../docs/decisions/0018-draft.md), [the Wiki](../../docs/decisions/0022-wiki-and-diagrams.md)) and to [Render](../../docs/decisions/0020-render.md), and `WorkspaceSwitcher.tsx` shows all of them in a menu. That loads the page anew, which ends whatever is still on its way, such as an image that is being
  downloaded: whoever starts something like that says so (`finishBeforeLeaving` in `shared/lib/unfinished.ts`). Every page of the router exists in all of them, except those in `aboutQuestions`, which only the main one has, and in `aboutConnections`, which the Wiki lacks (`router.tsx`). Tech and Life have pages of their own (`inNew`), and share only those in `everywhere`.
- `command-palette/` searches and runs commands. Titles are in memory and appear at once (`results.ts`). Texts are searched by the server
  (`text-search.ts`) and arrive later, so they come last, and nothing that was seen moves. A hit in an answer or a note never shows its
  words: `describe` in `results.ts` decides that. In Tech and Life, `results-in-new.ts` takes its place: everything is a concept there, and a result says where the words are, such as “Note on …”. `FilterRow.tsx` has the filters and templates (`features/search`) and says what cannot be a filter now.

`features/drawings` puts its canvas on top of the shell, which is `inert` meanwhile.

The side panel (`shell/PeekPanel.tsx`) shows a concept or question by rendering the panel its feature exports. In the Wiki, `usePeek` opens the page of a wiki instead.
