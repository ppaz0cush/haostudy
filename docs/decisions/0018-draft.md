# 0018 Draft is a second workspace in the same database

**Context.** The user wants a second place, for brainstorming and temporary notes, also about other things than interviews, such as finances (2026-12-29). It has everything that boards, concepts, texts and
the side panel can do, and gets every improvement and repair of them, but no questions, practice and revision. Nothing of it may turn up among his real notes, neither in the search nor for
an AI, and he throws most of it away from time to time.

**Decision.**

- _One database, one more workspace._ Every record belonged to a workspace already (`workspace_id`), because restoring a backup puts the data from before aside as another one. Draft is one more row in
  `workspaces`, with statuses of its own: `draft-current`, `draft-kept` and `draft-importing`. No table and no query had to change for it.
- _One app, under `/draft`,_ and under `/main` since [0019](0019-main-has-an-address.md). The address decides what a page shows, and the page asks `/draft/api/v1`. Every route, screen, check and test is the same one. Going from one workspace to the other loads the page
  anew, so nothing in memory can belong to both.
- _Nobody has to think of keeping them apart._ A request about Draft gets a database in which every `'current'` of a statement means the current data of Draft (`server/workspaces/spaces.ts`). Whoever forgets that there are two
  still writes something that only sees one. A test asks every route and every tool that reads whether something of the other one gets through (`server/workspaces/spaces.test.ts`).
- _Draft exists from the beginning,_ made by the migration. Nobody creates it, so two tabs cannot do so twice, and an app from before does not notice it.
- _Questions are refused by the server_ in Draft, whoever wants to store them.
- _One connection for AIs._ Every tool can be told which workspace it is about, and an address of Draft says it by itself. He would have to connect every AI twice otherwise.
- _“Clean up” is his alone._ An AI can mark a concept or a board as High, and delete a board when he asks for it. Which of his notes may go is decided by whoever has seen the list.

**Considered.**

- _A second database:_ would keep Draft from filling the first one. Each migration, release, copy and backup would have to happen twice, for something that is emptied now and then. All texts of his would need years to
  fill the 500 MB of one.
- _A second installation with its own address:_ a second password, a second connection for each AI, and two versions of the app.
- _A mark on each record that says “draft”:_ every list, count, search and tool would have to ask for it. One that forgets it mixes both.
- _Moving or linking something from one to the other:_ he does not need it. Both would have to know of each other then.

**Consequences.**

- Password, sessions, connections of AIs, settings such as the theme, and the space for files are the same for both. So are the kinds of connection since [0021](0021-shared-kinds.md). An image that only Draft had stays in the storage when it is deleted, as everywhere else.
- A backup from the settings has one workspace, and only the main one reminds of it. What is copied as a whole has both: before each release, and by `npm run tool -- backup`.
- Whatever has to see both must not name a status: `LIKE '%current%'`, `NOT LIKE '%importing%'` ([what is stored](../database.md#three-workspaces), also since [the Wiki](0022-wiki-and-diagrams.md)).
- Not everything in Draft is temporary: what matters, such as what he learns about finances, stays there for good (2026-12-31). So it is kept as safe as the main one, and only “Clean up” or he himself takes something away.
- After going back to a version from before, Draft cannot be seen, and is there again with the newer one.
