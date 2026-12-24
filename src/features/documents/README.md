# documents

Rich text for concepts and answers. This is the only folder that knows BlockNote and Shiki.

- `EditableDocument` is what other features use for editing. It creates the document with the first edit,
  shows load errors, and loads the editor's code (900 KB) on demand. Give it a `key` with the owner's id.
- `StoredReader` and `DocumentReader` show a document without the editor. Many of them fit on one page.
- `BlockEditor` adapts BlockNote: our stored blocks have the same structure, so `toEditor`/`fromEditor` only
  change types. Replacing the editor means rewriting this file, the files for drawings and
  `editor-theme.css`.
- When a document changes elsewhere, for example in another tab, `BlockEditor` merges what was typed since the last save
  (`mergeBlocks` in the domain). Editors complete blocks with default properties; `isSameContent` ignores those.
- `editor-schema.ts` lists the kinds of blocks. The reader must be able to show all of them.
- `DrawingBlock.tsx`, `BlockMenu.tsx` and `drawing-commands.ts` connect the editor with `features/drawings`: the block, its
  entry in the “/” menu, and pasting, which creates independent copies.
- `highlight.ts` is the shared syntax highlighter. Add a language to both maps there.
- Links to `/concepts/…` and `/questions/…` open the side panel (`document-links.ts`).

`document.css` (reader) and `editor-theme.css` (editor) must look the same. BlockNote's own CSS is not in a
layer, therefore selectors there are doubled (`.bn-root.bn-root`) to win.

Images are stored as attachments and referenced as `attachment:<id>`, never as base64.
Tests: `tests/e2e/documents.spec.ts`; the format itself in `src/domain/document`.
