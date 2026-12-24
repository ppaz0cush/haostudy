# app

Puts the features together. Nothing imports from here.

- `startup.ts` chooses the storage gateway. **This is where a server is connected.**
- `router.tsx` maps URLs to pages; each feature's pages are a separate chunk.
- `shell/` is the frame: sidebar, side panel, save state, app-wide shortcuts.
- `command-palette/` searches everything by title and runs commands.

The shell shows a concept or question in the side panel by importing the feature's panel lazily.
