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
- **Automatic backups** to a file or cloud folder chosen by the user, as long as there is no server.
- **Full-text search** in documents and drawings for the user. `ai-access/search.ts` does it for assistants already.
- **Diagrams from text** (Mermaid) as another kind of block, when drawing them is too slow.
- **Spaced repetition.** Suggest due questions from the review history (`QuestionReview`), which is recorded already.
- **Interview simulation.** Timed sessions with follow-up questions, based on the practice session.
- **AI assistance.** Suggest connections, missing concepts and questions. The user reviews every suggestion.
- **Mentions.** Link to a concept while typing in a document, with backlinks.
- **Import** from Markdown files or Notion. `domain/document` can parse Markdown already.
- **Whole graph.** All concepts at once. A nice picture, but less useful than exploring from one concept.

## Technical debt

- `Question.difficulty` is stored, but not shown since schema version 5. Remove it with the next migration, unless the user misses it.
- Three scenarios fail now and then when all of them run at once, and pass alone: undo on boards (two) and "keep pasted images"
  in drawings, which waits for the focus to return. Seen on 2026-12-25, also with the build before that day.
- `useBoardGraph` rebuilds all nodes when any concept changes. Unnoticeable with 100 nodes; look here first if boards
  with several hundred become slow.
- `document.css` and `editor-theme.css` describe the same typography twice, because the editor's markup differs.
