# 0022 A wiki is a concept in a third workspace, and a diagram is part of its text

**Context.** The user wants a place of its own for system design: long texts with an outline, and beside them diagrams with several layers, from the overview to the details, in which every box can say what it is about (2026-12-30).
It is only for texts, he draws every diagram himself, and nothing of it may turn up in Main or Draft. What is made for one workspace, he wants in all of them.

**Decision.**

- _The Wiki is a third workspace,_ made as [Draft](0018-draft.md) was: one more row, one more address (`/wiki`), the same app and the same routes. The server refuses what it does not have: questions, reviews, attempts, boards and connections.
- _A wiki is a concept there,_ and not a new kind of record. Table, views, pages, search, history, trash, backups, the API and the tools of AIs were there on the first day. Only the words differ: topics are called tags
  (`src/shared/config/space.ts`).
- _A feature belongs to every workspace,_ unless the user asks to hide it. Diagrams, the outline, "Only this section" and pages for templates came with the Wiki, and are in Main and Draft as well. What differs is how a text is shown first:
  in the Wiki to be read, with its outline, elsewhere to be written.
- _A diagram is part of its text._ It is a block that contains its layers, which are blocks with a drawing, and the notes of its boxes, which have blocks of their own. So whatever is done with a text is done with its diagrams: copying it, making a template of it,
  its history, the trash, the search, merging two tabs, backups and going back. It needed no table, no route and no migration.
- _In the editor it is one block, with everything in it packed into one property_ (`toEditor` and `fromEditor` in `src/features/documents/editor-schema.ts`). The editor would treat layers and notes as nested lines: Backspace, Tab, moving or selecting across them
  would tear a diagram apart without anybody seeing it. What is stored has them one by one, so the server can search them and compare them.
- _A box leads to its note with `/notes/<key>`,_ which only means something within its diagram. A copied diagram therefore keeps all links of its boxes, although its blocks and drawings are new. Shapes that are pasted into another diagram get a copy of their notes,
  and outside of diagrams they lose the link, because it would lead nowhere.
- _What a diagram consists of is changed by the user only,_ as [he alone draws](0017-only-the-user-draws.md). A program or an AI can write every word in it and take a whole diagram out, but not add one, and not add, remove or move layers and notes.
- _New drawings in a text are always diagrams_ (2026-12-31). "Drawing" and "Diagram" in one menu were two ways to the same thing. The block for a single drawing stays: every layer is one, and older texts and backups have them. The width of a picture is stored at its layer,
  as it is for a drawing.
- _The word for the workspace comes last in its status:_ `current-wiki`, not `wiki-current`. The version from before looks for the main workspace with `LIKE '%current'` and for Draft by its beginning. It would take a `wiki-current` for the main one, find no kinds of
  connection in it, and remove those of Draft after going back.

**Considered.**

- _Articles as records of their own, inside each other:_ a second table, filter, history, search and set of tools, for something that differs in its words. Pages do what "inside each other" was for, and one wiki can be on several of them.
- _A table for diagrams, with layers and notes:_ each of them would need its own history, trash and place in backups, and its own way to be copied, merged and found. An earlier version of a text would show the diagram of today.
- _Layers and notes as nested blocks in the editor as well:_ see above. No setting of the editor protects them from all of its keys.
- _Templates as concepts with a mark:_ every list, count, search and tool would have to leave them out. They stay records of their own, and have a page like a concept.
- _A link to each note with the id of its block:_ would be wrong in every copy, and nobody could change it there, because the server never writes into a drawing.

**Consequences.**

- A note, a layer or a name in two tabs is combined like any other part of a text. A drawing is still drawn in one tab at a time, layer by layer.
- Everything in a diagram counts towards the size of its text, except for the drawings, which are separate.
- After going back to a version from before, the Wiki cannot be seen, and is there again with the newer one. A text with a diagram can be read there, with its layers and notes one below the other, but not changed
  ([what is stored](../database.md#after-going-back)).
- `planAlignment` and `bothWorkspaces` name Main and Draft. Nearly everything else that depends on the workspace is a `Record<Space, …>`, which does not compile when one is missing.
