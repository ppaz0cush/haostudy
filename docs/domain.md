# Domain rules

Rules that hold no matter which screen a change comes from. They are implemented in `src/domain/operations`. Types and field descriptions are in
`src/domain/entities`. What the user wants is in [the model](model.md): where this page or the code says something else, that one is right.

```
Folder ──► Folder              Concept ──► one RichDocument ──► Drawings, Attachments
   └─────► TableView              │  ▲
             (a filter,           │  └─ Relationship ("line") ─► Concept
              holds nothing)      ├──► Topic ──► Topic above it
                                  ├──► Choice of "Type", values of Fields
                                  └──► PracticeResult (only in Tech)
```

| Record             | Id     | What it is                                                                                                    |
| ------------------ | ------ | ------------------------------------------------------------------------------------------------------------- |
| `Concept`          | `cpt_` | One thing to learn or practice. It has at most one text, its page                                             |
| `Topic`            | `top_` | What a concept is about: a name and a color. Topics are a tree                                                |
| `Field`            | `fld_` | Something that the user notes about every concept: choices, a text, a number or a day. `fld_type` is the type |
| `Choice`           | `cho_` | A value of a field with choices, or a type                                                                    |
| `Folder`           | `fol_` | Where table views are, as deep as the user likes                                                              |
| `TableView`        | `tbv_` | Filter, columns, layout, order of practice and what new concepts get, in one folder                           |
| `Relationship`     | `rel_` | A line from one concept to another. The app calls it "line" everywhere, only the code has this name           |
| `RelationshipType` | `rlt_` | A kind of line                                                                                                |
| `PracticeResult`   | `res_` | How well a concept was known once: no, partly or good                                                         |
| `RichDocument`     | `doc_` | A page as a list of blocks. Loaded when it is shown, as are drawings and files                                |
| `Drawing`          | `drw_` | A knowledge graph, a mindmap or a drawing in Excalidraw. The block on a page has its id                       |
| `Attachment`       | `att_` | Name and kind of a file. Blocks and drawings have its id. The file itself is stored under its checksum        |

Which property refers to what is in one table: `src/domain/references.ts`. Preferences are no record; they are stored as `Settings`
(`src/contract/api.ts`).

**There are two workspaces,** Tech and Life, and all of these rules hold in each of them as if the other one did not exist, except that they share the kinds of line: whatever happens to one happens in both
([decision 0026](decisions/0026-shared-kinds.md)). Life has no practice, so no results, no type "question", no concept of it and no kind of line "asks about": the server refuses them (`src/domain/spaces.ts`). [Render](decisions/0020-render.md) is none: its pages are no records.

**Whether others can read a concept** is no property of it ([decision 0027](decisions/0027-sharing.md)). It stands beside the knowledge, in `public_links`, so that no copy, backup or step back can make something public. Deleting the concept ends it.

## Concepts

**Everything is a concept.** An idea, a question, a wiki and a template are the same record with another type, which can be changed at any time without losing anything. A concept exists once.

**Templates** are only shown to somebody who asks for the type. Starting a page with one copies its text, so neither changes the other later.

**Status** says how good the page is, from new to solid. The user decides it, and practicing does not change it. **Priority** is high, medium or low, and new concepts begin with medium. What he means by it is in [the model](model.md).

**His own fields** are in the concept (`values`, by the id of the field), and `src/domain/field-values.ts` is the only place that takes them apart. Two tabs, undo and the history treat each field as a property of its own (`field:<id>`). What a
field holds, and whether it takes several choices, never changes. Deleting a field or choice leaves the values where they are, and nobody shows them, so it is all there when the field comes back. Concepts of a type
that is deleted have none. The types for questions and templates stay, because the app needs them.

**Topics are a tree.** A concept gets only the nearest one. Asking for one finds everything below it as well. When one is deleted, its concepts and the topics in it go to the one above, and no concept is deleted.

**Two computers can make a circle** of topics or folders. The one that was changed last goes to the first level (`restoring.ts`), and until then nothing that walks the tree runs forever (`domain/queries/tree.ts`).

**Dates** are ISO strings in UTC. They sort correctly as text. Created and modified can be corrected by hand (`setDates`), but not into the future, and not modified before created. The next edit sets modified to
now again. `datesSetAt` notes when that was done, because saving must know which version is really newer (`data/merge.ts`).

**Ids** have a readable prefix and never change. They are part of URLs.

## Folders, table views and filters

They hold no concepts, so deleting them deletes none. A folder that is deleted takes along what is in it.

**What a filter means is written once** (`meaningOf` in `domain/queries/table-filter.ts`), for the app and the server, which makes SQL of it. What was deleted or is half chosen is left out before anything is compared, because it would let
everything through in an "or". Conditions (`domain/queries/conditions.ts`) are joined with "and" or "or", with one level of groups.

**A new concept gets** what the filter asks every concept for, and for the rest what the table view says (`givenInTable`).

**A filter by days** (`domain/queries/date-filter.ts`) stores "the last 7 days" like this, and never as a date, so a table view still means it next year. A day is one of the user's, from
midnight to midnight where he is. The server cannot know where that is: it takes the time zone that it is told, and UTC otherwise (`server/shared/dates.ts`).

## Pages, links and notes

**Links on pages** are normal links to `/concepts/<id>` (`src/domain/document/links.ts`), with or without the website and the workspace in front, as they were written. They are no lines, and nothing changes them when their target is renamed or deleted.

**A note belongs to exactly one place** and is stored in it: words, a block, a node, an arrow or a line. It is Markdown with a few things (`src/domain/notes`), and everything that walks through texts has to keep it. Words have one note, so
selecting some that have one opens it. A concept has none, because it has a page.

**A question on a page** is a block with the address of a concept of that type. Making one also makes the line "asks about".

**Columns** (`src/domain/document/columns.ts`) are a block that has two or more columns in it, each with a width compared to the others and with ordinary blocks, but no columns. They only say where something stands: when two computers change them, the blocks in them are
joined like all others. What is left with one column is none any more, and its blocks stand on the page.

**A diagram in Mermaid** (`src/domain/mermaid`) is a block that stores the code, as the user has pasted it, and the name that he has given it. It is a text and no drawing: nothing in it leads to a concept, and AIs write and change it. What makes the code work is only done to the address that opens it.

## Drawings

A drawing belongs to the page that shows it. Copying or pasting it creates an independent one. Its images are shared, because files never change. What was drawn in two places at the same time goes together (`joinDrawings`). Only
where both have changed the same thing, the later change counts, and the other version is kept until the user has chosen. Only the user draws ([why](decisions/0017-only-the-user-draws.md)).

**A node is the same in all three kinds:** words, perhaps a note, and perhaps the address of one concept. `drawn-nodes.ts` says what is on a drawing, whichever kind it is. As long as nothing else was written on it (`isNamed`), a node is called like its
concept, and keeps the last name when that is gone.

**A graph stores no line.** It shows every line between its concepts that is not hidden on it (`hiddenLineIds`). An arrow with an end that is only text is stored in the graph, and becomes a line as soon as both ends are concepts
(`turnIntoLines`). Branches of a mindmap and arrows in Excalidraw are never lines.

**A frame names nothing that is in it:** a node names its frame, and is only in it as long as its middle is, so ask `src/domain/graph/frames.ts` and never the id alone.

**No two concepts of a workspace share a name** (`src/domain/queries/concept-names.ts`), and a concept can have several: its name, and `otherNames` such as "K8s" for "Kubernetes". All of them count in the same way. Compared are all
words, without regard to capitals, spaces and the way in which accents are stored; a name without words is none. Whoever can ask for another name asks (`conceptCalled`): fields say it, and programs are refused. Everywhere else the
newcomer gives way (`fitNames`), also what comes back and what two computers have made at once: its name gets " (2)" behind the first line (`freeName`), and one of its other names is left out. The database does not check it, because a
name must never keep anything from being saved. Two that came with a backup stay as they are until one of them is renamed. Whoever looks for a concept by words asks `rankConcepts`, which knows all names.

**"Point to a concept"** is how a node or words of a text come to a concept: to the one that is called so, to another one, or to a new one (`makeConcept`). All of it is one step with the change of the page or drawing. A new concept gets the
topics of the page, and the note becomes the first text of its own page. With a concept that existed, the note stays where it is, and nothing is written on its page.

**Lines are global.** The same two concepts can be connected several times with different kinds, but not twice with the same kind and direction. When a change makes two of them equal, one stays, with the notes of both and his words for it (`changeOrMerge`). Kinds read from both sides ("uses", "used by"). "related to" always exists; when another kind is
deleted, its lines become "related to".

## Practice

A rating appends a `PracticeResult`. It is never dated before the one it follows, even if the clock was set back, and it is not an edit: `updatedAt` stays. **The last result, its day and the number in a concept are only a summary** of its results
(`summarizeResults`), made again after everything that changes them. Only the last result can be corrected, because the next one began from what it said. Taking one back leaves no trace of it. Results
older than 90 days count as "never" (`FORGOTTEN_AFTER_DAYS`).

Which concepts come and in which order is in `domain/queries/table-practice.ts`.

## Deleting and taking back

| Action                 | Effect                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| Delete a concept       | Also deletes its lines and results. Its page goes to the trash with it. Links to it stay words |
| … and what it drew     | Also deletes the concepts that are only used on its page, as far as the user wants             |
| Delete a topic         | Its concepts and the topics below it get the one above                                         |
| Delete a folder        | Also deletes the folders and table views in it. Concepts stay                                  |
| Delete a field, choice | Nobody shows the values any more. They are still there when it comes back                      |
| Delete a kind of line  | Its lines become "related to", in Tech and in Life. They get it back when it returns           |

**Only used here** (`onlyUsedHere`, for the app and for AIs) means that nothing needs the concept once the page is gone. It stays because of a line, a link or a drawing on a page that stays. It looks deeper: a concept with a
drawing of its own takes along what is only used there. In doubt it stays.

What was deleted stays in the trash, with its page, until the user deletes it there for good. Texts and drawings that lost their owner in another way are listed there as well, for example a drawing whose block was deleted.

**Taking back that something was created** removes it only while nothing else uses it, no link and no node leads to it, and nobody has changed it. Dates do not count as a change.

**What undo brings back** has to follow these rules, too, whatever has happened since (`fitRestored`). It no longer refers to anything that is gone, and a line does not return when the two concepts are connected in that way again.

## What an AI has done

Everything for one request of the user (a job) can be taken back at once, also weeks later (`src/domain/undoing`). All of it goes, and whatever the user or another AI has done since stays, with everything that this needs:

- **A field** goes back if it still has the value from the AI. In a list, what the AI added goes, what it removed comes back, and the rest stays.
- **What it deleted** comes back, unless it is there again. When the job has put it back itself and the user has deleted it since, that is his decision, and it stays deleted.
- **What it created** goes into the trash as one entry, unless somebody has worked on it, on its page or in a drawing, or something that stays needs it. New dates are no work.
- **A page** goes back block by block, and a toggle with everything in it is one block. What the user has written stays, and so does a block that both have
  changed. Above all of this is one promise: **every passage that was on the page before the job or was written by somebody else since, and that is there when
  he undoes the job, is there afterwards**, wherever it stands. A passage is a sentence, a line or a table cell, or five words in a row of it. So when an AI
  has divided a paragraph and he has deleted one half, the other half stays. And when only one of his sentences would go, exactly that one returns beside what
  there is now, as it looked; from tables, code and pictures all of it returns. Rather twice than never, and all of this is named. What the AI has made of a
  sentence is not his. A sentence that he has deleted stays away when the AI has only touched its paragraph. When the AI has moved, joined, divided or
  rewritten the paragraph, his own version comes back complete, also with that sentence. That a concept has a page is not taken back, because he may have
  gone on writing there. No text, drawing or file is ever deleted.
- **A drawing** only goes back as a whole. **A setting** goes back if it still has the value from the AI. **Practice** goes as if it had never been.

What stays is named with its reason: it was changed since, something needs it, it is gone, or an earlier version is missing. A job is only undone when nothing
is named: every block that is not as it was before is, too. Only a few words of the AI, fewer than five in a row, that somebody has moved into
another paragraph can stay without being named, because they could be his own. When it is certain that another job is the only reason, that one is named and
can be undone first, and then the rest of this one. Bringing back undoes the undoing, by the same rules.

An AI may undo what another one has done and bring back what was undone, because the user can ask it to. Who has undone a job or brought it back last is noted with it.
