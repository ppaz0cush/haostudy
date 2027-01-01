# 0026 Tech and Life share the kinds of line, and each keeps a copy

_The user wanted one list for Main and Draft on 2026-12-31 (0021, in Git as of `2cc90536^`), and for Tech and Life on 2027-01-01. They had been separate for a day by mistake._

**Context.** The kinds of line ("uses", "part of", his own) are the words with which he relates things, and they are the same words everywhere. With two lists he has to set up each one twice. Everything else stays separate, and there is no line between a concept of Tech and one of Life.

**Decision.**

- _Each workspace keeps its own copy, and both change in the same step._ `saveChanges` is the only way in for the app, other tabs, the trash, the history and undoing. When it stores a kind, it stores it in the other workspace in the same batch (`server/workspaces/shared-kinds.ts`): both or none. There it is a change like any
  other, with a revision, a history and an entry in the trash, so open tabs need nothing new.
- _What a kind takes along happens in both._ When it is deleted, lines of both become "related to". When it returns, by undo or from the trash of either workspace, those of both get it back. The words that he has written on a line are its own and never change.
- _He is asked before that_, because he does not see the lines of the other workspace. The question says how many there are in Tech and in Life. A kind without lines goes without a question.
- _Where the copies differ, they are made the same_ when the app is opened, and before a kind is changed. The one that was changed last counts, also when only its place in the list was changed. The other one stays in the history (`lost`). What only one of both has comes to the other. What everybody has from the beginning, and
  nobody has changed, never replaces anything.
- _"asks about" is only in Tech,_ because it belongs to questions. The server refuses it in Life.

**Considered.**

- _One list that belongs to no workspace:_ lines refer to their kind in the database, and backups, history, trash and synchronization belong to one workspace. All of it would need a second way.
- _A migration that makes them the same:_ it would run only once, and restoring a backup of one workspace can separate them again.
- _A kind that only one of both has was deleted in the other one, so it goes:_ then a backup would not bring everything that is in it. So it is there again, and he deletes it once more, in both.

**Consequences.**

- "Used here" in the settings counts only the workspace that he is in.
- A backup has the kinds of its time. After restoring it, a wording that was changed later stays, and kinds that were added since are there as well.
- Ctrl+Z right after "Add kind" does not know that the other workspace uses it by now: the lines there become "related to", and get the kind back with redo or from the trash.
- Life has no "asks about", so moving a kind there can move "asks about" in Tech by one place.
