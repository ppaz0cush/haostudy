# Backlog

Ordered by expected value. Remove an entry when it is done; its behavior then belongs in `openspec/specs`.

## Next

- **Dragging pages** in the sidebar, instead of the menu, if the user wants to order them often.
- **Topics and pages.** If the user stops using topics after some weeks, Revision could practice by page instead. Ask him first.

## Later, when the need is confirmed

- **Diagrams that are written as text** (Mermaid) as another kind of block, when drawing them is too slow. Ask him first whether an AI may write them: it does not draw ([decision 0017](decisions/0017-only-the-user-draws.md)), but this would be a text.
- **Layers for boards that are drawings,** as [diagrams in texts](decisions/0022-wiki-and-diagrams.md) have them.
- **An outline for answers to questions.** Concepts and templates have a page for reading, with an outline that also changes the headings. A question only has its headings at the side. The page would have to hide them together with the answer.
- **Spaced repetition.** Suggest due questions from the review history (`QuestionReview`), which is recorded already.
- **AI assistance.** Suggest connections, missing concepts and questions. The user reviews every suggestion.
- **Import** of many Markdown files or a whole Notion workspace at once. One page at a time can be pasted.
- **Whole graph.** All concepts at once. A nice picture, but less useful than exploring from one concept.

## Small findings

Real, but not worth an interruption. Fix them when working on the same place. Most come from the audit of 2026-12-25.

**Documents and drawings**

- Opening a folded branch of a mindmap that he has arranged by hand can put it over another one. "Sort" or dragging helps (`features/drawings/mindmap/layout.ts`).
- The stored picture of a mindmap, for backups and programs, keeps the old title of a concept that was renamed until the mindmap itself is changed. The app shows the new one.

- When the page is closed or reloaded before a pasted image has been downloaded from its website, the image stays a link, without a
  message (`features/documents/pasted-images.ts`).
- Undoing a new block keeps it, with the user's own words, when another tab has written into it (`features/documents/put-back.ts`). Left on
  purpose: undo would have to guess which words in it are whose, and a wrong guess loses text. What is too much can be deleted by hand.
- Undo can leave words there twice, or bring back words that were deleted elsewhere, after two editors have joined, split or moved the
  same lines (`features/documents/outside-text.ts`). Left on purpose: it happens in about 2 of 1000 random rounds of
  `two-editors.test.tsx`, and none of 9000 rounds lost text. The history of ProseMirror silently skips the half of a step whose place is
  gone. Only a history of our own could undo a step completely or not at all.

- "Mentioned in" does not know the boxes of a diagram in a text that lead to a concept or question, only the shapes of a board and what is written in the notes (`server/mentions/mentions.ts`).
- After the canvas of a drawing was closed, the drawing is sometimes not selected any more, so Ctrl+C copies nothing until it is selected again: about 1 of 60 times in a scenario
  that presses keys without any pause (`rememberCursor` in `features/drawings/DrawingHost.tsx`).

**Everywhere**

- "Sign in again" opens over somebody who is writing when his session has ended (after 30 days, or signed out elsewhere). No text is lost, but the letters
  of that moment land in the field for the password.
- With the keyboard only, the sidebar comes before the page, one or two Tab steps for each of the user's pages. A link "Skip to content" would help.

**Boards and exploration**

- The filter "Knowledge" in the list of boards only finds graphs. "Mentioned in" of a concept names the drawings as well.

- Creating a topic or a concept while choosing some takes two undo steps, each of them named in its message: first the link, then what was
  created (`TopicPicker.tsx`, `ConceptPicker.tsx`). One step would need a transaction from every place that opens these pickers.
- Undoing "Delete question" and then the later "Delete topic" brings both back, but not the link between them (`domain/operations/restoring.ts`).

**Tables and practice**

- When two tabs or computers rate the same question without knowing of each other, both reviews are kept and counted. But undoing the later
  one gives the question the confidence from before both, and not that of the other review. The same happens when both of them take their rating
  back and bring it back in turns (`data/merge.ts`, `data/revert.ts`). To know better, reviews would have to learn what came before them
  while they are combined. A rule that only guesses could overwrite a confidence that was set by hand, which is worse.

- After undoing "Archive", the date in "Modified" is the present one (`data/revert.ts`: undoing is a modification of its own).
- "Arrange by closeness" can put a concept without connections on the line between two others (`domain/queries/force-layout.ts`).
- The column "Note" of the questions is narrow, and "Topics" says the same in every row while one topic is filtered. Both can be changed under "View",
  for each view on its own. If the user does that every time, other defaults would be better (`features/questions/question-table.tsx`).

**AIs**

- The reminder of a missing backup starts with the first change that is made in the app, not with one of an AI (`data/last-backup.ts`). The user writes nearly every day,
  so it hardly matters.
- "Undo all" for a job with more than about 1,000 new things, and for a text of 1,000 paragraphs, needs more computing here than Cloudflare allows for one request. If it ever stops
  one, nothing is lost, but it does not get further: each request reads the list of the whole job again (`server/activity/outline.ts`).
- Reading one drawing looks through all texts, to say which one shows it: 2,770 rows with the demo content (`server/drawings/drawings.ts`). An index of only those texts that show
  a drawing would help, when there are hundreds of drawings.
- An AI sees that a drawing has other versions from another computer, but cannot read or choose them.
- After "Undo all" of something that an AI has restored, the trash does not say "linked from 5 questions" any more. Restoring brings the links back nevertheless.
- After a very large import, an AI is told several times to search again until all texts are prepared (`server/search/texts.ts`), and may give up before.

## Technical debt

- `npm start` takes the part that starts and updates versions from the folder of the project (`tools/versions`), not from the version in use. Half finished changes there can keep
  the app on the own computer from starting. The website is not affected.
- Never tried for real: signing in with ChatGPT, Claude and Grok by an agent, because the tests only imitate them (`server/connect/connect.test.ts`; the user himself has connected an AI since 2026-12-28), pasting from the user's own Notion and Google Docs, the start together with Windows, installing the app as a window, and a second folder in OneDrive.
- Changing one thing at a time in the code, to see which mistake no test notices, was done for `src/domain` and `src/data`, for the server only as a
  spot check (26 changes), and not for `tools/backup`.
- `@cloudflare/vite-plugin` 2 needs another configuration, and that decides the name of the user's database file. Try it with a copy of a data folder
  ([libraries](libraries.md)).
- A backup reads every file into memory, about five times the size of the archive (`tools/backup`). Worth changing when an archive passes 1 GB.
- Failures in the tests of the server name a wrong line, because their project has no source maps (`vite.config.ts`).
- What is not used any more stays, because it costs nothing: `Question.difficulty` (the user was told that the values are kept), and the tables of `UNUSED_LISTS`
  ([how they could go](database.md#what-is-stored-only-grows)).
- On the user's computer, a daily backup that has problems is kept for good (`tools/backup/tidy.ts`), one for each day until somebody solves the problem.
- Many tests depend on details of the demo content (`src/mock-data/generate.ts`).
- `useBoardGraph` rebuilds all nodes when any concept changes. Unnoticeable with 100 nodes; look here first if boards
  with several hundred become slow.
- `document.css` and `editor-theme.css` describe the same typography twice, because the editor's markup differs.
