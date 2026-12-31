# 0021 Both workspaces share the kinds of connection, and each keeps a copy

**Context.** [Draft](0018-draft.md) had kinds of connection of its own, so the user had to set up each one twice. He wants one list, and to see that it is shared (2026-12-31). Everything else stays separate.

**Decision.**

- _Each workspace keeps its own copy, and both change in the same step._ `saveChanges` is the only way in for the app, programs, AIs, the trash and undoing. When it stores a kind, it stores it in the other workspace in the same batch
  (`server/workspaces/shared-kinds.ts`): both or none. There it is a change like any other, with a revision, a history and an entry in the trash, so open tabs need nothing new.
- _What a kind takes along happens in both._ When it is deleted, connections of both become "related to". When it returns, by undo or from the trash of either workspace, those of both get it back.
- _Where the copies differ, they are made the same_ when the app is opened, and before a kind is changed. The one that was changed last counts, the other one stays in the history (`lost`), and what only one of both has comes to
  the other. What Draft has had from the beginning, and nobody has changed or used, gives way.

**Considered.**

- _One list that belongs to no workspace:_ the connections of a workspace refer to its kinds in the database, and backups, history, trash and synchronization belong to one workspace. All of it would need a second way, and the version from before would find no kinds.
- _A migration that makes them the same:_ a release refuses one that changes what is stored, for good reasons. It would also run only once, and going back or restoring a backup can separate them again.
- _The main workspace always wins:_ a kind that he has renamed in Draft would lose its name.

**Consequences.**

- "Used here" in the settings, and the answer to a program or an AI that deletes a kind, only count the workspace that was asked.
- A backup has the kinds of its time. After restoring it, a wording that was changed later stays, and kinds that were added since are there as well.
- What an AI has created stays when only the other workspace uses it. Ctrl+Z right after "Add kind" does not know that: the connections there become "related to", and get the kind back with redo or from the trash.
- After going back to a version from before, each workspace changes its own again. With the newer version they become the same, and a kind that was deleted in only one of them is there again.
