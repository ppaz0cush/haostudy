# Domain rules

Rules that hold no matter which screen a change comes from. They are implemented in `src/domain/operations` and
tested in `operations.test.ts`. Types and field descriptions are in `src/domain/entities`.

```
Topic ─┬─ groups ──► Concept ◄── relates to ── Question ──► QuestionReview (append-only)
       │               │  ▲                       │  └────► Attempt ──► QuestionReview, once it is rated
       │               │  └─ Relationship ─► Concept
       └─ groups ──► Board ──► BoardNode ──► Concept       Concept, Question, Attempt, Template ──► one RichDocument each
```

| Record             | Id     | What it is                                                                                                            |
| ------------------ | ------ | --------------------------------------------------------------------------------------------------------------------- |
| `Topic`            | `top_` | A label with a color. Files concepts, questions and boards                                                            |
| `Subpage`          | `sub_` | A page that the user has put into Knowledge, Questions or Boards                                                      |
| `Concept`          | `cpt_` | Something to know. Has at most one text                                                                               |
| `RelationshipType` | `rlt_` | A kind of connection                                                                                                  |
| `Relationship`     | `rel_` | A connection from one concept to another                                                                              |
| `Board`            | `brd_` | A graph of concepts, a drawing, or a mindmap                                                                          |
| `BoardNode`        | `nod_` | One concept on one board, with its place and size                                                                     |
| `BoardFrame`       | `frm_` | A titled, colored area behind some concepts of one board                                                              |
| `Question`         | `qst_` | An interview question. Has at most one text, its answer                                                               |
| `QuestionReview`   | `rev_` | How well an answer was recalled once                                                                                  |
| `Attempt`          | `atm_` | A question answered from memory, in writing. Has at most one text. Not knowledge                                      |
| `SavedView`        | `viw_` | Filter, columns and order of a table, and whether its rows are cards on a board                                       |
| `Template`         | `tpl_` | What a new text or a new concept starts with. Has at most one text. Not knowledge                                     |
| `RichDocument`     | `doc_` | A text as a list of blocks. Loaded when it is shown, as are drawings and files                                        |
| `Drawing`          | `drw_` | A drawing. The block in a text has its id, a layer of a diagram there, or the board that it is. A mindmap is one, too |
| `Attachment`       | `att_` | Name and kind of a file. Blocks and drawings have its id. The file itself is stored under its checksum                |

Which property refers to what is in one table: `src/domain/references.ts`. Preferences are no record; they are stored as `Settings`
(`src/contract/api.ts`), and so are the templates of the search, each of which belongs to one workspace (`src/contract/search-templates.ts`).

**There are three workspaces,** the main one, Draft and the Wiki (Render is none: its pages are no records), and all of these rules hold in each of them, as if the others did not exist. No record refers to one in another. Only the kinds of connection are the same in the main one and Draft ([why](decisions/0021-shared-kinds.md)). Draft has no questions, and
so no reviews, attempts, and pages or views of questions. The Wiki has no boards and connections either, not even the kind “related to”. The server refuses them (`src/domain/spaces.ts`). A wiki is a concept, and a tag is a topic: only the words are different.

**Concepts are global.** A concept exists once. Boards, questions and topics refer to it. Titles do not have to be
unique, but the interface suggests existing ones first.

**Pages** (`Subpage`) are places, while topics say what something is about. The user puts them into Knowledge, Questions or Boards (`scope`), each of which
has its own. There are two levels, so whatever is in a page has none in it. A concept, question or board can be on several of its kind, was put there by hand
(`subpageIds`), and is always on the main page as well. A page does not show what is only on one in it. It has views of its own
(`SavedView.subpageIds`); a view without a page belongs to the main one. When two computers put pages into each other, one of them goes to the first level
(`fitSubpage`), and when both put the same thing on pages, it is on all of them. A question does not follow its concepts onto a page.

**Templates are not knowledge.** No table, search, number or practice contains them, but backups, history and trash do. Inserting one copies
its text, so neither changes the other later. The four that everybody begins with are ordinary records from a migration
(`starting-templates.ts`), and nothing brings them back when the user has deleted them. A template can have topics (`topicIds`), in an order: they are what a new
concept gets that is started with it. They say nothing about the template itself, so a topic does not count or list it.

**Relationships are global, too.** They connect concepts, not nodes. A board shows every relationship between the
concepts on it, except those hidden on that board. The same pair can be connected several times with different
kinds, but not twice with the same kind and direction.

**A board is a graph or a drawing.** That is chosen when it is created (`Board.drawingIds`: none, or exactly one) and never changes. A drawing has no nodes. Its
shapes can lead to a concept or question, each to one, and most lead nowhere. Its arrows are lines, not relationships. Its drawing belongs to it alone, as
one in a text belongs to the text: a copy of the board gets its own, it goes to the trash and comes back with the board, and is deleted for good with it. If it is
lost nevertheless, an empty one takes its place, because the board would turn into a graph otherwise (`drawingOf`).

**A mindmap is a drawing** with a format of its own ([why](decisions/0023-mindmaps.md), `src/domain/mindmap`), on a board (`Board.isMindmap`) or in a text. It has branches below each other, around one in the middle, and some that stand on their own (`isLoose`).
A branch can lead to a concept or question, and shows its present title while the user has written nothing else (`isNamed`). **A branch is no connection:** moving or removing one never touches a relationship. Those between its concepts are
looked up and shown beside the branches, and a line (`lines`) exists only on this map. Either every branch has a place (`isFree`), or the map arranges itself. What it leads to counts like the links of a drawn board, also when it is in a text.

**Kinds of connection** (`RelationshipType`) read from both sides ("uses", "used by"). "related to" always
exists; when another kind is deleted, its relationships become "related to". The main workspace and Draft share them.

**Links in texts** are normal links to `/concepts/<id>` and `/questions/<id>` (`src/domain/document/links.ts`), stored [without `/main`](decisions/0019-main-has-an-address.md) also when somebody writes it. They are words, not
relationships: a board does not show them, and nothing changes them when their target is renamed, archived or deleted. Where something is
mentioned is not stored anywhere. The shapes of a board have the same links, so they count as well; the boxes of a diagram in a text have them too, but only what is written in its notes counts. The server looks it up in the texts whenever somebody asks, so it cannot be out of date.

**A frame belongs to its board,** and so does what is in it: a node names its frame (`frameId`), and a concept knows nothing about it. All
places are those on the board, also in a frame. A node is only in its frame as long as its middle is, so always ask `frameOf` and never the id
alone: two computers can have moved both at once, and the version before frames moves nodes without knowing them. That needs no repair afterwards. Whoever puts a node
somewhere puts it into the frame that is there; a frame that is moved takes along what is in it, and nothing that it passes; and one with another size has what is
inside then (`src/domain/operations/frames.ts`).

**Removing, archiving, deleting**

| Action                | Effect                                                                             |
| --------------------- | ---------------------------------------------------------------------------------- |
| Remove from a board   | Deletes the node. The concept, its document and relationships stay                 |
| Archive               | Hides it from tables, search and exploration. Nothing is deleted                   |
| Delete a concept      | Also deletes its nodes and relationships, and unlinks it from questions and topics |
| Delete a question     | Also deletes its reviews and attempts. Concepts stay                               |
| Throw away an attempt | Its review stays                                                                   |
| Delete a topic        | Deletes the label, also from templates. Everything filed under it stays            |
| Delete a page         | Also deletes the pages in it and their views. What is on them stays                |
| Delete a board        | Deletes its nodes and frames, or its drawing. Concepts and relationships stay      |
| … and its concepts    | Also deletes the concepts that are nowhere else, as "Delete a concept" does        |
| Delete a frame        | What is in it stays on the board, where it is                                      |
| Delete a template     | Texts that were started with it stay as they are                                   |

**Nowhere else** (`onlyHere` in `src/domain/queries/only-here.ts`, for the app and for AIs) means that nothing needs the concept once the boards are gone. It stays because of another board, a question, a topic of which it is a
fundamental, a link in a text or drawing that stays, or a relationship to a concept that is not on these boards. A relationship between two concepts of the boards keeps neither, because otherwise a single one that is used
elsewhere would keep nearly all. Links are followed: a concept that stays keeps what its text links to. Topics that it is filed under, pages and views are no reason. In doubt it stays.

What was deleted stays in the trash, with its text, until the user deletes it there for good. Texts and drawings that lost their owner
in another way are listed there as well, for example a drawing whose block was deleted.

**Taking back that something was created** removes it only while nothing else uses it (`idsInUse`) and nobody has changed it.
A question with an answer, a rearranged board, or a topic that something is filed under stays, and with it everything that was
created in the same step. Dates do not count as a change.

**What undo brings back** has to follow these rules, too, whatever has happened since (`fitRestored`). It no longer refers to
anything that is gone, a connection whose kind was deleted becomes "related to", and a connection does not return, or get its former
kind back, when the two concepts are connected in that way again.

**What an AI has done** for one request of the user (a job) can be taken back at once, also weeks later (`src/domain/undoing`). All of it goes, and whatever
the user or another AI has done since stays, with everything that this needs:

- **A field** goes back if it still has the value from the AI. In a list, what the AI added goes, what it removed comes back, and the rest stays. The place
  on a board, with the frame, is one value.
- **What it deleted** comes back, unless it is there again. When the job has put it back itself and the user has deleted it since, that is his decision, and it
  stays deleted.
- **What it created** goes into the trash as one entry, unless somebody has worked on it, in its text or in a drawing in it, or something that stays
  needs it: a connection, a place on a board, a question, or a link in a text or on a board. New dates are no work, and neither is arranging things on a board that is new as well.
- **A text** goes back block by block, and a toggle with everything in it is one block. A diagram is not: each of its layers and notes goes back by itself. What the user has written stays, and so does a block that both have
  changed. Above all of this is one promise: **every passage that was in the text before the job or was written by somebody else since, and that is there when
  he undoes the job, is there afterwards**, wherever it stands. A passage is a sentence, a line or a table cell, or five words in a row of it. So when an AI
  has divided a paragraph and he has deleted one half, the other half stays. And when only one of his sentences would go, exactly that one returns beside what
  there is now, as it looked; from tables, code and pictures all of it returns. Rather twice than never, and all of this is named. What the AI has made of a
  sentence is not his. A sentence that he has deleted stays away when the AI has only touched its paragraph. When the AI has moved, joined, divided or
  rewritten the paragraph, his own version comes back complete, also with that sentence. That a concept has a text is not taken back, because he may have
  gone on writing there. No text, drawing or file is ever deleted.
- **A drawing** only goes back as a whole. **A setting** goes back if it still has the value from the AI. **Practice** goes as if it had never been.

What stays is named with its reason: it was changed since, something needs it, it is gone, or an earlier version is missing. A job is only undone when nothing
is named: every block of a text that is not as it was before is, too. Only a few words of the AI, fewer than five in a row, that somebody has moved into
another paragraph can stay without being named, because they could be his own. When it is certain that another job is the only reason, that one is named and
can be undone first, and then the rest of this one. Bringing back undoes the undoing, by the same rules.

An AI may undo what another one has done, because the user can ask it to. Two things only he can do himself: undo a job that has recorded **practice**, because
past practice is his, and bring back what **he** has undone. Who has undone a job or brought it back last is noted with it.

**Drawings** belong to the documents that show them, or to the board that they are. Copying or pasting a drawing creates an independent one. Its images are
shared, because files never change. When a drawing was changed in two places at the same time, both versions are kept until
the user has chosen.

**A diagram is a part of its text,** not a record ([why](decisions/0022-wiki-and-diagrams.md), `src/domain/document/diagrams.ts`): a block with a name that contains its layers, each of them a drawing with a
name, and the notes of its boxes, each with a title and a text of its own. It always has at least one layer. A box leads to its note with the link `/notes/<key>`, which only means something in that diagram: boxes in all layers can share a note, a
copied diagram has notes of its own with the same keys, and without its note a box stays as it is. The headings in a note are none of the text around it. Only the user adds, removes or moves
layers and notes, and draws; programs and AIs change the words, or take out a whole diagram.

**Status** of a concept or question: new (only noted down), editing (still being written), learning, solid (known well). It is set by
hand. Practicing does not change it: how well an answer was recalled is the confidence, and the user decides what that means.

**Recall.** Confidence goes from 1 (blank) to 5 (fluent); null means not rated. Rating a recall appends a `QuestionReview` and
updates the question. It is never dated before the review it follows, even if the clock was set back. It is not an edit:
`updatedAt` stays, so "recently modified" means the content. Below 4, or without a rating, a question "needs practice". A review
can be taken back right after rating. Rating again within five minutes corrects it; hiding the answer or waiting longer makes the
next rating a new review. Going back to a question in the running practice session is an explicit correction, so it changes that
review at any time. Otherwise a review is never touched later, because future spaced repetition depends on it. Taking a review
back leaves no trace of it: the review after it then started from the confidence before both, unless another one was set by hand
in between. The same goes for undoing a correction. `reviewCount`, `lastReviewedAt` and `confidence` of the question are a summary of its reviews; confidence can also be
set by hand.

**Attempts.** Most questions are answered in the head or in the field for sketching, which is emptied with the rating. For a complete problem there
is an `Attempt`: a text with a clock. It refers to its review, and not the other way round, so a review is the same with and without one. As long as
it refers to none it is unfinished, also when its review was taken back: nobody's writing disappears because of a wrong number. One without a
text and with less than a minute on the clock is untouched (`isUntouched`): nothing offers it, and the next attempt at the question uses it again. No table,
search, number or "Mentioned in" contains attempts, because they may be wrong; backups, history and trash do. The clock counts the time in which the
text could be written, not the time between beginning and rating (`domain/attempt-clock.ts`).

**Note.** One per question, for what to remember next time. Writing it is an edit, not a review. It can give hints, so it is hidden
together with the answer, except in the table.

**Practice selection** (`src/domain/queries/practice.ts`): weakest first means confidence, then priority, then the longest time
since the last review, and random order among equals so that topics mix.

**Topics follow knowledge once.** Linking a concept to a question adds the topics of the concept (`linkConcepts`). After that both are independent: a topic
that is removed stays away, and unlinking the concept or changing its topics changes nothing.

**The advanced filter** (`domain/queries/conditions.ts`) joins conditions with "and" or "or", with one level of groups. It applies in addition to the other
filters. A condition that is switched off or half chosen is left out before anything is compared, because it would let everything through in an "or". The
server makes SQL of the same list (`server/shared/conditions.ts`), and `server/shared/filters.test.ts` compares both.

**A filter by days** (`DateFilter` in `domain/queries/date-filter.ts`) is about when something was created or modified: any day, the last days with today as the last of
them, or from one day to another, where each end can be open. "The last 7 days" is stored like this, and never as a date, so a saved view still means it next year. A day is one of the user's, from
midnight to midnight where he is. The server cannot know where that is: it takes the time zone that it is told, and UTC otherwise (`server/shared/dates.ts`).

**Fundamentals** are an ordered list of concepts per topic (`fundamentalConceptIds`). A concept can be fundamental
to several topics.

**Priority** is High, Medium or Low, for concepts, questions and boards. New concepts and boards begin with Low, questions with Medium, as the user has
decided. He sets it; nothing else changes it.

**Ids** have a readable prefix (`cpt_`, `qst_`, `brd_`, …) and never change. They are part of URLs.

**Dates** are ISO strings in UTC. They sort correctly as text. Created and modified can be corrected by hand for concepts,
questions and boards (`setDates`), but not into the future, and not modified before created. The next edit sets modified to
now again. `datesSetAt` notes when that was done, because saving must know which version is really newer (`data/merge.ts`).

## Tech and Life

The two new workspaces ([what he wants](redesign/model.md), [design](redesign/design.md)) have everything in concepts. The rules above hold there as well, unless these say something else. Questions, attempts, boards, pages, views and templates are
no records there: a question and a template are concepts of that type, and everything that is drawn is in a text.

| Record           | Id     | What it is                                                                                                                                 |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `Field`          | `fld_` | A property that the user has made for all concepts, which holds choices, a text, a number or a day. `fld_type` is the type                 |
| `Choice`         | `cho_` | A value of a field with choices, or a type                                                                                                 |
| `Folder`         | `fol_` | Where table views are, as deep as the user likes                                                                                           |
| `TableView`      | `tbv_` | Filter, columns, layout and order of practice, in one folder                                                                               |
| `PracticeResult` | `res_` | How well a concept was known once: no, partly or good. Only in Tech. Without a rating, it is the text of an attempt and counts for nothing |

- **Values are in the concept** (`values`, by the id of the field), and `src/domain/field-values.ts` is the only place that takes them apart. Two tabs, undo and the history treat each field as a property of its own (`field:<id>`). What a field holds, and whether it takes
  several choices, never changes.
- **Deleting a field or choice leaves the values where they are,** and nobody shows them. So it is all there when the field comes back. Concepts of a type that is deleted have none. The types for questions and templates stay, because the app needs them.
- **Topics are a tree.** Asking for one finds everything below it as well. When one is deleted, its concepts and the topics in it go to the one above. Deleting a folder takes along what is in it.
- **Two computers can make a circle** of topics or folders. The one that was changed last goes to the first level (`restoring.ts`), and until then nothing that walks the tree runs forever (`queries/tree.ts`).
- **The last result, its day and the number in a concept are only a summary** of its results (`summarizeResults`), made again after everything that changes them. Only the last result can be corrected. Practicing does not change when a concept was edited. Results
  older than 90 days count as “never” (`FORGOTTEN_AFTER_DAYS`).
- **What a filter means is written once** (`meaningOf` in `queries/table-filter.ts`), for the app and the server. What was deleted or is half chosen is left out. Templates only come when the filter asks for them.
