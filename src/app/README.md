# app

Puts the features together. Nothing imports from here.

- `Root.tsx` shows what comes before the app: signing in, choosing a password, the first data, or an error. `startup.ts` finds out
  which, and connects the server.
- `router.tsx` maps URLs to pages; each feature's pages are a separate chunk. `startup.ts` fetches all of them ahead of time, and
  asks to reload when a part is missing because the app was updated.
- `report-failures.ts` tells the user about errors that nobody has caught ([Errors](../../docs/architecture.md#errors)), but not
  about those that React has repaired on its own.
- `shell/` is the frame: sidebar, side panel, save state, app-wide shortcuts. `pages.ts` lists the pages for sidebar, command
  palette and shortcuts, and `commands.ts` what else can be done from everywhere. `StartupError.tsx` and `RouteError.tsx` appear when
  something is broken. They must not need what may be the reason, and always offer to download the data (`RescueButton.tsx`).
- `command-palette/` searches everything by title and runs commands.

`features/drawings` puts its canvas on top of the shell, which is `inert` meanwhile.

The side panel (`shell/PeekPanel.tsx`) shows a concept or question by rendering the panel its feature exports.
