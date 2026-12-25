# app

Puts the features together. Nothing imports from here.

- `startup.ts` chooses the storage gateway. **This is where a server is connected.**
- `router.tsx` maps URLs to pages; each feature's pages are a separate chunk.
- `shell/` is the frame: sidebar, side panel, save state, app-wide shortcuts. `StartupScreen.tsx` and `RouteError.tsx` appear when
  something is broken. They must not need what may be the reason, and always offer to download the data (`RescueButton.tsx`).
- `command-palette/` searches everything by title and runs commands.

`features/drawings` puts its canvas on top of the shell, which is `inert` meanwhile.

The side panel (`shell/PeekPanel.tsx`) shows a concept or question by rendering the panel its feature exports.
