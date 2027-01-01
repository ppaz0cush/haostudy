# 0023 A mindmap is a drawing with a format of its own

_Since January 2027 a mindmap is always on a page, and there are no boards ([0025](0025-everything-is-a-concept.md)). Everything about its format still holds._

**Context.** The user wants mindmaps as in Notion: typed with Tab and Enter, arranged by themselves, as a board and inside every text. After trying a demo on 2026-12-31 he asked for two more things: to put branches wherever he likes, with a
button that sorts them again, and branches that are concepts, "like a knowledge graph". He decided that a branch between two concepts is no connection.

**Decision.**

- _A mindmap is a drawing whose `content.format` is `mindmap`,_ with an engine of its own (`src/features/drawings/mindmap`) beside that of Excalidraw. History, trash, backups, copies, two versions from two computers, one tab that writes, the search and
  what a deleted concept is needed for were there on the first day.
- _What is stored is our own_ (`src/domain/mindmap`), so the server can tell an AI what is on it. Branches are a flat list with the id of the one above, because whoever looks for links in drawings reads one entry of a list after the other.
- _`Board.isMindmap` says only what a board is,_ for the list, for programs, and for what takes the place of a drawing that is lost. What opens it follows from the format alone. A backup from a version that does not know the flag gets it back from the format.
- _A branch leads to a concept with a link,_ as a shape on a board does. It shows the present title only while the user has written nothing else (`isNamed`), and keeps the last one for the search, for backups and for when the concept is gone.
- _Every branch says its own color_ (since 2027-01-02, before only main branches did). The user wanted to color single nodes, and "the next node created, anywhere," to have the color of the one before. What does not say it has that of the one above
  it, so older maps look as before without being converted.
- _Branches say nothing about the knowledge._ Connections between concepts on the map are looked up and drawn beside the branches. So sorting or tidying up never changes the graph.
- _Everything has a place, or nothing has._ The map arranges itself until one branch is dropped somewhere. Then all of them get the place that they have, so that nothing ever moves that nobody has touched.
- _In the app, it is always drawn anew,_ also in a text, because it depends on titles and connections. The stored picture is for backups, programs and the version before, and can be a little older.
- _Its undo is one with that of the knowledge,_ by turns, as while exploring: connecting two concepts and moving a branch are done one after the other on the same canvas.
- _It is ready for writing when it opens._ Nothing on it can be moved without meaning to, and nobody wants to press "Edit" before a thought.

**Considered.**

- _Mind Elixir, simple-mind-map, jsMind:_ each has an editor, an undo and a look of its own, which would have to be made to fit. Arranging branches is 200 lines.
- _A graph board with another layout:_ every branch would have to be a concept. Quick thoughts would fill the knowledge with things that are none.
- _Records for branches:_ a table, and moving a branch would be a hundred written rows. A mindmap is read and written as a whole.
- _Miro inside of a text:_ not in backups, not found by the search, not without a connection, and it forgets where the user was.

**Consequences.**

- After going back to a version from before, a mindmap in a text is a picture that cannot be changed, and one on a board cannot be shown. Nothing of it is lost ([what is stored](../database.md#after-going-back)).
- What two computers have changed on the same mindmap goes together, as with every drawing ([domain](../domain.md#drawings)).
- A layer of a diagram is always free: only its canvas has notes.
