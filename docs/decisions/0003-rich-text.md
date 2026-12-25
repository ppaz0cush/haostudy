# 0003 BlockNote behind our own document format

**Context.** Knowledge written over years outlives any editor. Editing should feel like Notion: blocks, slash menu, tables,
code, images. Many documents must be readable on one page.

**Decision.** Use BlockNote for editing. Store documents in our own typed block format (`domain/entities/document.ts`), which
has the same structure, so conversion is a cast in one file. Show documents outside of the editor with a small reader of our
own. Highlight code with Shiki, shared by both. Import and export Markdown in the domain layer.

**Considered**

- _Tiptap or Lexical:_ more control, but block handles, menus and tables would be ours to build and maintain.
- _Markdown as the storage format:_ portable, but loses column widths, colors and nesting, and every edit is a conversion.

BlockNote is built on Tiptap and ProseMirror. We use them directly, through `@tiptap/pm`, only for what BlockNote does not
offer: showing what was written elsewhere without moving the cursor or touching the undo history. Keep it at the version that
BlockNote uses, because a second copy would not know the documents of the first.

**Consequences.** Replacing the editor means one adapter and one stylesheet. The typography exists twice, for editor and
reader; the colors of text exist once. The editor is 900 KB and therefore loaded on demand and ahead of time.

A document with blocks, inline content, formatting or properties that this version does not know, for example from a newer
one, is only shown, by the reader. It cannot be edited, so nothing of it is lost. Taking a property away from the editor
therefore needs a migration that removes it from the stored documents, or they can never be edited again.
