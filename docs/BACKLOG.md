# Backlog

Ordered by expected value. Remove an entry when it is done; its behavior then belongs in `openspec/specs`.

## Later, when the need is confirmed

- **Diagrams that are written as text** (Mermaid) as another kind of block, when drawing them is too slow. Ask him first whether an AI may write them: it does not draw ([decision 0017](decisions/0017-only-the-user-draws.md)), but this would be a text.
- **Spaced repetition.** Suggest what is due from the results of practice (`PracticeResult`), which are all kept. The user does not want a plan or reminders now ([the model](model.md#practice)).
- **AI assistance.** Suggest missing concepts and questions. The user reviews every suggestion.
- **Import** of many Markdown files or a whole Notion workspace at once. One page at a time can be pasted.
- **Ways to show a table view,** such as cards in columns, and a table view as a block on a page. The user has decided on 2027-01-01 not to have them.

## Small findings

Real, but not worth an interruption. Fix them when working on the same place.

**Pages and drawings**

- Opening a folded branch of a mindmap that he has arranged by hand can put it over another one. "Sort" or dragging helps (`features/drawings/mindmap/layout.ts`).
- The stored picture of a drawing, for backups and programs, keeps the old name of a concept that was renamed until the drawing itself is changed. The app shows the new one.
- When the page is closed or reloaded before a pasted image has been downloaded from its website, the image stays a link, without a
  message (`features/documents/pasted-images.ts`).
- Undoing a new block keeps it, with the user's own words, when another tab has written into it (`features/documents/put-back.ts`). Left on
  purpose: undo would have to guess which words in it are whose, and a wrong guess loses text. What is too much can be deleted by hand.
- Undo can leave words there twice, or bring back words that were deleted elsewhere, after two editors have joined, split or moved the
  same lines (`features/documents/outside-text.ts`). Left on purpose: it happens in about 2 of 1000 random rounds of
  `two-editors.test.tsx`, and none of 9000 rounds lost text. The history of ProseMirror silently skips the half of a step whose place is
  gone. Only a history of our own could undo a step completely or not at all.

**Everywhere**

- "Sign in again" opens over somebody who is writing when his session has ended (after 30 days, or signed out elsewhere). No text is lost, but the letters
  of that moment land in the field for the password.
- With the keyboard only, the sidebar comes before the page, one or two Tab steps for each folder. A link "Skip to content" would help.
- Creating a topic or a choice while choosing some takes two undo steps, each of them named in its message: first what was chosen, then what was created. One step would need a transaction from every place that opens these pickers.

**Practice**

- When two tabs or computers rate the same concept without knowing of each other, both results are kept and counted. But undoing the later
  one gives the concept the result from before both, and not that of the other one. The same happens when both of them take their rating
  back and bring it back in turns (`data/merge.ts`, `data/revert.ts`). To know better, results would have to learn what came before them
  while they are combined.

**AIs**

- The reminder of a missing backup starts with the first change that is made in the app, not with one of an AI (`data/last-backup.ts`). The user writes nearly every day,
  so it hardly matters.
- "Undo all" for a job with more than about 1,000 new things, and for a text of 1,000 paragraphs, needs more computing here than Cloudflare allows for one request. If it ever stops
  one, nothing is lost, but it does not get further: each request reads the list of the whole job again (`server/activity/outline.ts`).
- An AI sees that a drawing has other versions from another computer, but cannot read or choose them.
- After a very large import, an AI is told several times to search again until all texts are prepared (`server/search/texts.ts`), and may give up before.

## Technical debt

- **Tests:** [what is missing](testing.md#what-is-behind-since-tech-and-life) since Tech and Life.
- Never tried for real: signing in with ChatGPT, Claude and Grok by an agent, because the tests only imitate them (`server/connect/connect.test.ts`; the user himself has connected an AI since 2026-12-28), pasting from the user's own Notion and Google Docs, and installing the app as a window.
- `@cloudflare/vite-plugin` 2 needs another configuration ([libraries](libraries.md#held-back-on-purpose)).
- A backup reads every file into memory, about five times the size of the archive (`tools/backup`). Worth changing when an archive passes 1 GB.
- Failures in the tests of the server name a wrong line, because their project has no source maps (`vite.config.ts`).
- `document.css` and `editor-theme.css` describe the same typography twice, because the editor's markup differs.
- Lines are called `Relationship` and `relationships` in the code and the database, because renaming them would only be work.
- Once no browser of the user has unsaved changes from before Tech and Life, `src/data/from-before.ts` can go.
