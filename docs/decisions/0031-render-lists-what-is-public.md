# 0031 Render lists everything that is public, and has no archive

**Context.** The user shared a concept and looked for it in Render, because its link begins with the address of Render (2027-01-02). It was not there: only the concept itself said that it is shared, so nothing told him what strangers can read. He also asked why Render has "Active" and "Archived", when what matters there is public or private.

**Decision.**

- _One list, with All, Public and Private above._ The concepts that he has shared stand among the pages, as another kind. The server reads them together with the pages (`listShared` in `server/public/links.ts`), from both workspaces, so Render still loads none of his notes.
- _Render only ends the sharing._ Everything else about a concept, also sharing it again, is done in its workspace, which knows what has to be said then. So deleting is not offered when a concept is selected.
- _No archive._ He deletes small pages when they are done, and no page was archived. The column `archived_at` stays in the database, and nothing sets it: a page that has a date there is in the list like every other one, and the version from before can still read it. AIs that ask for it are told that it is gone.

**Considered.**

- _A tab of its own for shared concepts,_ beside "Active" and "Archived": two ways to divide one list, and he would look for the same thing in two places.
- _All concepts, also the private ones:_ that would be all of his notes, and they have their folders.

**Consequences.**

- A page can only be there or be deleted, for good.
- A third kind that becomes public one day also needs its line in `listShared` and in `src/features/render/items.ts`.
