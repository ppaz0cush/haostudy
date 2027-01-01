# 0029 Columns come from BlockNote's add-on, and the project is free software under the GPL

**Context.** He wants columns on pages as in Notion (2027-01-02, [the model](../model.md#pages)). BlockNote has them only in `@blocknote/xl-multi-column`, which is free under the GPL-3.0 or costs money. Whoever gives a program that contains such a part to others has to give it under the same license, with its source. He has agreed to that.

**Decision.**

- _The project has the license GPL-3.0_ (`LICENSE`). Its source is public anyway, and nobody is asked for anything else. Strangers get only the reader of shared pages, which does not contain the add-on.
- _What is stored is our own shape,_ as for every block: a `columnList` with two or more `column`, and those with the blocks (`src/domain/document/columns.ts`). Merging, undoing, Markdown, the reader and backups know it without the add-on.
- _One function takes apart what is no list of columns any more_ (`withFittingColumns`). The editor does that by itself, but columns also change while two computers are merged, when a step is taken back, and when a program removes a block. It never loses a block. What a program sends has to have the right shape.
- _The add-on is changed in three places_ (`column-blocks.ts`): a block that is moved straight down by its handle does not become a column, there are none in columns, and dragging a border is one step for Ctrl+Z.

**Considered.**

- _Columns of our own:_ no license, but dragging, widths, and what Enter and Backspace do at every edge are what is hard about them, and the add-on has the version of the editor.
- _The paid license:_ the project has to cost nothing.
- _Two cells of a table:_ cells hold no lists, drawings or code.

**Consequences.**

- The add-on has to have exactly the version of the other packages of `@blocknote`.
- Who takes parts of this project into a program for others has to publish that under the GPL as well. To get out of that, replace `column-blocks.ts`; no page changes.
- A version from before shows a page with columns for reading only, and loses nothing of it ([database](../database.md#after-going-back)).
