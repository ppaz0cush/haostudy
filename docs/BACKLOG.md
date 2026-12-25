# Backlog

Ordered by expected value. Remove an entry when it is done; its behavior then belongs in `openspec/specs`.

## Next

_Empty until the user has given feedback._

## Later, when the need is confirmed

- **Backend.** REST gateway, sign-in, sync across devices. To decide then: conflict handling per field or by
  revision, batch ids for safe retries, storage for images, full-text search on the server. The user plans to use
  Cloudflare's free tier: records in D1 (at most 2 MB each), files in R2.
- **AI assistants that write.** Create, edit, connect and delete through MCP, with undo. The user wants this as the next step of AI
  access. To decide: which changes need a confirmation, and how the user sees what was changed.
- **Automatic backups** to a file or cloud folder chosen by the user, as long as there is no server. So far there is a reminder.
- **Full-text search** in documents and drawings for the user. `ai-access/search.ts` does it for assistants already.
- **Diagrams from text** (Mermaid) as another kind of block, when drawing them is too slow.
- **Spaced repetition.** Suggest due questions from the review history (`QuestionReview`), which is recorded already.
- **Interview simulation.** Timed sessions with follow-up questions, based on the practice session.
- **AI assistance.** Suggest connections, missing concepts and questions. The user reviews every suggestion.
- **Mentions.** Link to a concept while typing in a document, with backlinks.
- **Import** from Markdown files or Notion. `domain/document` can parse Markdown already. It also returns code that is bold or
  a link, which the editor cannot open (`features/documents/unknown-content.ts`).
- **Whole graph.** All concepts at once. A nice picture, but less useful than exploring from one concept.

## Small findings

Real, but not worth an interruption. Fix them when working on the same place. Most come from the audit of 2026-12-25.

**Documents and drawings**

- After an update, "Try again" cannot load the editor or a drawing until the page is reloaded (`features/drawings/DrawingHost.tsx`).
- Links that are pasted into a drawing can load content from other servers, against the spec (`ExcalidrawEditor.tsx`).
- The Back button of the browser changes the page underneath an open drawing (`drawing-session.ts`).
- The browser's own menu "Open image in new tab" runs a script inside of a stored SVG with access to the app's data. A
  Content-Security-Policy would prevent it.
- Properties of a block that the editor does not know are lost with the first edit ([decision](decisions/0003-rich-text.md)).
- An image that is pasted, undone before its download has finished, and redone stays a link without a message.
- When the first words of a document arrive from another tab while the cursor waits in the empty editor, typing continues that
  paragraph (`features/documents/outside-changes.ts`).
- Undoing a new block keeps it, with the user's own words, when another tab has written into it (`features/documents/put-back.ts`).
- Undo can leave words there twice after two editors have joined, split or moved the same lines (`features/documents/outside-text.ts`).

**Boards and exploration**

- Creating a topic or a concept while choosing some takes two undo steps, each of them named in its message: first the link, then what was
  created (`TopicPicker.tsx`, `ConceptPicker.tsx`). One step would need a transaction from every place that opens these pickers.
- Undoing "Delete question" and then the later "Delete topic" brings both back, but not the link between them (`domain/operations/restoring.ts`).

**Tables and practice**

- When two tabs or computers rate the same question without knowing of each other, both reviews are kept and counted. But undoing the later
  one gives the question the confidence from before both, and not that of the other review. The same happens when both of them take their rating
  back and bring it back in turns (`data/merge.ts`, `data/revert.ts`). To know better, reviews would have to learn what came before them
  while they are combined. A rule that only guesses could overwrite a confidence that was set by hand, which is worse.
- "Just now" does not change while a page stays open (`shared/lib/format.ts`).

**App and settings**

- The collapsed sidebar shows neither whether everything is saved nor that a backup is due.
- After switching to another window and back, Escape in a field restores the text that was saved by the switch, not the one before.
- Faint text has slightly less contrast than recommended (`tokens.css`), and segmented choices ignore the arrow keys (`controls.tsx`).
- Whoever creates something and undoes that before it was saved, within about a second, sees the page reload by itself as soon as something is
  saved in another tab or on another computer. Nothing is lost except for the steps to undo. The server counts the deletion of what it never had
  as a change, but does not note it, so it cannot tell what is new since (`logChanges` in `server/workspaces/save.ts`, `delta.ts`). Either the
  queue drops such a change (`data/persistence/queue.ts`), or the server notes it.

**AI access**

- `list_records` with a topic returns nothing for most collections instead of an error (`read-tools.ts`).
- `get_record` leaves out labels of connections and archived questions without saying so (`read-tools.ts`).
- The Markdown for assistants changes code blocks and nesting (`domain/document/markdown-writer.ts`).
- A tab that was not reloaded after an update answers with old code (`connection.ts`).

## Technical debt

- `Question.difficulty` is stored, but not shown since schema version 5. The user was told that the values are kept, so ask before
  a migration removes it.
- Many tests depend on details of the demo content (`src/mock-data/generate.ts`).
- The scenario "other websites are turned away" runs into its time limit against a development server.
- `useBoardGraph` rebuilds all nodes when any concept changes. Unnoticeable with 100 nodes; look here first if boards
  with several hundred become slow.
- `document.css` and `editor-theme.css` describe the same typography twice, because the editor's markup differs.
