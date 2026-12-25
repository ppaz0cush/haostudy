# app

Puts the features together. Nothing imports from here.

- `Root.tsx` shows what comes before the app: signing in, choosing a password, the first data, or an error. `startup.ts` finds out
  which, and connects the server.
- `router.tsx` maps URLs to pages; each feature's pages are a separate chunk. `startup.ts` fetches most of them ahead of time, and
  asks to reload when one is missing because the app was updated.
- `shell/` is the frame: sidebar, side panel, save state, app-wide shortcuts. `StartupError.tsx` and `RouteError.tsx` appear when
  something is broken. They must not need what may be the reason, and always offer to download the data (`RescueButton.tsx`).
- `command-palette/` searches and runs commands. Titles are in memory and appear at once (`results.ts`). Texts are searched by the server
  (`text-search.ts`) and arrive later, so they come last, and nothing that was seen moves. A hit in an answer or a note never shows its
  words: `describe` in `results.ts` decides that.

`features/drawings` puts its canvas on top of the shell, which is `inert` meanwhile.

The side panel (`shell/PeekPanel.tsx`) shows a concept or question by rendering the panel its feature exports.
