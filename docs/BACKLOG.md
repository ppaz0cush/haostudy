# Backlog

Ordered by expected value. Remove an entry when it is done; its behavior then belongs in `openspec/specs`.

## Later, when the need is confirmed

- **Spaced repetition.** Suggest what is due from the results of practice (`PracticeResult`), which are all kept. The user does not want a plan or reminders now ([the model](model.md#practice)).
- **AI assistance.** Suggest missing concepts and questions. The user reviews every suggestion.
- **Import** of many Markdown files or a whole Notion workspace at once. One page at a time can be pasted.
- **Ways to show a table view,** such as cards in columns, and a table view as a block on a page. The user has decided on 2027-01-01 not to have them.

## Small findings

Real, but not worth an interruption. Fix them when working on the same place.

**Pages and drawings**

- Opening a folded branch of a mindmap that he has arranged by hand can put it over another one. "Sort" or dragging helps (`features/drawings/mindmap/layout.ts`).
- The stored picture of a drawing, for backups and programs, keeps the old name of a concept that was renamed until the drawing itself is changed. The app shows the new one.
- Undoing a new block keeps it, with the user's own words, when another tab has written into it (`features/documents/put-back.ts`). Left on
  purpose: undo would have to guess which words in it are whose, and a wrong guess loses text. What is too much can be deleted by hand.
- Undo can leave words there twice, or bring back words that were deleted elsewhere, after two editors have joined, split or moved the
  same lines (`features/documents/outside-text.ts`). Left on purpose: it happens in about 2 of 1000 random rounds of
  `two-editors.test.tsx`, and none of 9000 rounds lost text. The history of ProseMirror silently skips the half of a step whose place is
  gone. Only a history of our own could undo a step completely or not at all.

- Ctrl+Home in the first fifth of a second after a click from outside into a text moves the cursor only for the eye, and the next letter lands where the click was. Only tests are that fast (2027-01-02, with BlockNote 0.58 and 0.59).
- A table that is made wider by dragging its right edge needs one Ctrl+Z for each new column, since BlockNote 0.59. Dragging the lower edge is one step.
- Taking back a change of a table after the same table was changed elsewhere, or an old version of it was brought back, can leave a row or word there twice, or move the words of a row one column further. In about 1 of 1000 random rounds with two tabs in one table, the history of ProseMirror fails, and Ctrl+Z does nothing until the page is reloaded. No word is lost (2027-01-02, with BlockNote 0.58 and 0.59).
- Ctrl+Z does nothing directly after a row or column was dragged or cells were merged with the bar, until one clicks into the text: the keyboard is still at the button (2027-01-02, with both).
- A line of a box that is dragged to the right edge of its own box stands beside the box and still in it. What is too much can be deleted by hand, and Ctrl+Z takes it back (2027-01-02, with both).
- Text together with a table, dragged from a website into a cell, takes the table apart at this cell. Dropped between two lines or pasted, it comes in well (2027-01-02, with both).
- The “+” below a table that has only a header row makes the new row a header as well. “Add row below” does not (2027-01-02, with both).

**Everywhere**

- "Sign in again" opens over somebody who is writing when his session has ended (after 30 days, or signed out elsewhere). No text is lost, but the letters
  of that moment land in the field for the password.
- With the keyboard only, the sidebar comes before the page, one or two Tab steps for each folder. A link "Skip to content" would help.
- Creating a topic or a choice while choosing some takes two undo steps, each of them named in its message: first what was chosen, then what was created. One step would need a transaction from every place that opens these pickers.

**AIs**

- The reminder of a missing backup starts with the first change that is made in the app, not with one of an AI (`data/last-backup.ts`). The user writes nearly every day,
  so it hardly matters.
- "Undo all" for a job with more than about 1,000 new things, and for a text of 1,000 paragraphs, needs more computing here than Cloudflare allows for one request. If it ever stops
  one, nothing is lost, but it does not get further: each request reads the list of the whole job again (`server/activity/outline.ts`).
- An AI sees that a drawing has other versions from another computer, but cannot read or choose them.
- After a very large import, an AI is told several times to search again until all texts are prepared (`server/search/texts.ts`), and may give up before.

## Technical debt

- **Tests:** [what is missing](testing.md#what-is-missing).
- When one indents a line while another tab, computer or AI changes it, both versions stay, one of them without the change (`src/domain/document/merge-blocks.ts`). Nothing is lost, and what is too much can be deleted by hand.
- Never tried for real: signing in with ChatGPT, Claude and Grok by an agent, because the tests only imitate them (`server/connect/connect.test.ts`; the user himself has connected an AI since 2026-12-28), pasting from the user's own Notion and Google Docs, and installing the app as a window.
- `@cloudflare/vite-plugin` 2 needs another configuration ([libraries](libraries.md#held-back-on-purpose)).
- A backup reads every file into memory, about five times the size of the archive (`tools/backup`). Worth changing when an archive passes 1 GB.
- Failures in the tests of the server name a wrong line, because their project has no source maps (`vite.config.ts`).
- `document.css` and `editor-theme.css` describe the same typography twice, because the editor's markup differs.
- Lines are called `Relationship` and `relationships` in the code and the database, because renaming them would only be work.
- Once no browser of the user has unsaved changes from before Tech and Life, `src/data/from-before.ts` can go.
