# documents

Rich text for concepts, answers, attempts and templates. This is the only folder that knows BlockNote and Shiki.

- `EditableDocument` is what other features use for editing. It creates the document with the first edit,
  shows load errors, and loads the editor's code (900 KB) on demand. Until that is there, or when it cannot be fetched, the
  document can be read. Give it a `key` with the owner's id. An editor that is open is never unmounted, whatever happens to the
  document: the user may be typing, and without the editor the letters would be shortcuts. For the same reason, `use-early-typing.tsx` has
  the keyboard while the editor of a new text is still loading, and hands over what was typed.
- `StoredReader` and `DocumentReader` show a document without the editor. Many of them fit on one page. With `drawingAsItWas`, an earlier text shows its drawings from that time.
- `show-passage.ts` scrolls to the `passage` that `EditableDocument` is given and marks it. It finds blocks by their id in the
  editor and in the reader. It must not change the editor's elements, because the editor would take that for something written.
- `MissingText` is what both show when a concept or question refers to a text that is not stored. That must not look empty.
- `SafeEditor` starts the editor, or shows the document with the reader and a notice if it contains something that the editor
  does not know (`unknownContent` in the domain). BlockNote fails with such content, and saving would lose it.
- `BlockEditor` adapts BlockNote: our stored blocks have the same structure, so `toEditor`/`fromEditor` only
  change types. Replacing the editor means rewriting this file, the files for drawings and
  `editor-theme.css`.
- A document can be open several times: on the page, in the side panel and in other tabs. `BlockEditor` remembers the content
  it last had in common with the store. Whatever else is stored gets shown, merged with what was typed since
  (`mergeBlocks` in the domain), and every save says what it is based on, so that `saveDocument` can merge as well. Editors
  complete blocks with default properties; `isSameContent` ignores those.
- `outside-changes.ts` puts what was written elsewhere into the editor and leaves the undo history alone. Do not use
  `editor.replaceBlocks` for that: Ctrl+Z would then remove the text of the other tab. `replace-difference.ts` replaces only
  what differs, down to the letters of one cell, because the cursor and the undo steps are lost with the text around them.
  The empty line of an empty document stays while the cursor waits in it, so that nobody types into the words of others.
- `outside-text.ts` remembers what was written, deleted and moved elsewhere, because undo and redo can reverse it: they bring back
  a moved block as it was before the move. It then puts the text back and removes blocks that are not wanted (`put-back.ts`), and
  the opposite of a corrected undo leads to the document from before. If words would still be missing after that, the step stays as
  it is (`losesText`). A block in which something was written elsewhere stays when the user undoes adding it.
  `two-editors.test.tsx` does random things in two editors; let it play some thousand rounds after a change here, since 100 do not
  find everything. A round that fails belongs to its `FORMER_FAILURES`.
- `editor-schema.ts` lists the kinds of blocks. The reader must show all of them: a new kind needs a case in `DocumentReader`,
  otherwise `DocumentReader.test.tsx` fails. `TableView`, `FileView`, `CodeView` and `InlineContent` are its parts.
- `block-types.ts` lists what a line can become, with the names under which it is found: `BlockMenu.tsx` offers that and the templates after “/”,
  `BlockTypeSelect.tsx` in the toolbar. `turn-into.ts` changes what is written already: a heading that folds takes its section along,
  several lines become one callout. Lines of the app's menus look the same everywhere (`shared/ui/menu-look.ts`).
- `CalloutBlock.tsx` is the box for hints. What it contains is nested in it, which is why every tool that visits the children of a block
  finds it without knowing callouts. `callout-look.ts` has the icon, color and meaning of each kind, also for the reader.
- `DocumentOutline.tsx` lists the headings of a long text, only for going there. The outline in which they are changed is in `features/reading`. A page that wants them has an `OutlineProvider` around it and an `OutlinePlace` beside
  the text; `EditableDocument` puts them there. Which headings, and from which length on, says `documentOutline` in the domain.
- `FoldedPart.tsx` folds in the reader. `left-open.ts` keeps what is open where BlockNote does (`toggle-<id of the block>` in the browser), because the
  reader is what the user sees until the editor is there. That belongs to this browser and not to the document.
- `text-steps.ts` is for what changes a text together with something else: a question that is made in it, a concept of words, and the questions of a template. All of it is one `transact`, so that one
  Ctrl+Z takes it back, also outside of the text, and nothing can be stored without the rest. The text comes back through `outside-changes.ts`, and `app-steps.ts` gives the step its place between those of
  the editor, so that there is only one Ctrl+Z for the user.
- `page-blocks.ts` is the list of blocks that other features have added. `begin` says what a new one is made of, and `renew` gives a copy in a page that starts with a template something of its own.
- `StartLine.tsx` offers the templates while the text is one empty line, and `insert-template.ts` puts a copy of one at the cursor, as one step
  for Ctrl+Z. The line lies over the space that `editor-theme.css` reserves for it, so nothing moves when it goes. `starting-texts.ts` says which templates there are:
  in Tech and Life the concepts of that type, otherwise what `features/templates` has.
- `DrawingBlock.tsx` and `drawing-commands.ts` connect the editor with `features/drawings`: the block of a single drawing, which only texts from before have, and pasting,
  which creates independent copies. `ResizablePicture.tsx` is its picture and that of a layer.
- `DiagramBlock.tsx` is a [diagram](../../../docs/decisions/0022-wiki-and-diagrams.md) in the text. Stored, its layers and notes are blocks nested in it; in the editor it is one block that has all of them packed in one property
  (`toEditor`, `fromEditor`). As hidden blocks they would be lost with Backspace, Tab or by moving something. It shows a line with its name and layers, and the picture of one, also for the reader. `ChangeDiagramContext` changes them, and is null where the text can only be read. `layer-look.tsx` remembers what is shown and folded, and `open-diagram.ts` opens it: beside the
  text where the page has room for it (`features/reading`), otherwise on top of everything.
- `EditablePart` in `EditableDocument.tsx` is an editor for a part of a text that is stored within another one: the note of a box. `shown-part.ts` hides everything but one section in the editor, without changing the text.
- `BlockHandle.tsx` adds what the app can do with a block, or with all that are selected, to the menu of BlockNote's handle: a link to it, a template of it.
- `pasted-content.ts` decides how text from elsewhere is read. BlockNote does most of it, but takes the plain text for Markdown as soon as
  anything in it looks like that, and knows no boxes and no folded parts of websites. `pasted-html.ts` rewrites the elements of websites
  into what the editor understands, `notion-blocks.ts` reads Notion's own format, and the domain reads Markdown. What the
  clipboard of each program looks like is in [pasted-examples](pasted-examples/README.md).
- `pasted-images.ts` makes sure that images from websites are stored. BlockNote prefers formatted text to files, so an image
  copied in a browser would only be linked. Images within pasted text are downloaded afterwards, if the website allows it.
  What was undone at that moment is a link again when redo brings it back, and is downloaded then.
- `cursor.ts` decides where typing goes on: below a file that was just inserted, and at the end after a click below the text. What it
  adds belongs to the undo step of the file.
- `stored-files.ts` saves stored files, and `EditorToolbar.tsx` makes “Download” in BlockNote's toolbar use it. Never open a
  stored file in a tab: a script in it, for example in an SVG, would run with access to the app's data.
- **Notes** (only in Tech and Life): `note-schema.ts` gives words the style `note`, and every block the property `note`. `editor-notes.ts` shows ●, opens the notes of an editor, remembers where each of them belongs
  while the text changes, and writes them through the editor, so that Ctrl+Z takes them back. It also keeps notes that the editor would lose, as when two lines are joined. `ReaderNotes.tsx` is the same for reading.
- `highlight.ts` is the shared syntax highlighter. Add a language to both maps there.
- Links to `/concepts/…` and `/questions/…`, also with `/main` and the website in front, open the side panel (`src/navigation/follow-link.ts`), and in the Wiki the page, at a passage if they end with
  the id of a block.
- `MentionMenu.tsx` is the list behind “@”, and `mention-options.ts` decides what it offers and when it stays away. It uses BlockNote's
  suggestion menu, which takes Enter as long as it is open, even if it is empty: an empty list has to be closed. Choosing something
  removes what was typed after “@”, so the undo step has to begin before that (`startUndoStep`). Its
  list always has a selected entry and takes Enter. When only “Create …” is left, a hidden entry (`none`) is the selected one, and
  `prepareEnter` closes the list, so that Enter after “as @levelsio says” is a new line and not a new concept.
- `MentionedIn` lists where a concept or question is mentioned, and leads to the first of these places. `useMentions` asks the server, and again when a text was stored
  (`src/data/mentions.ts`).

`document.css` (reader) and `editor-theme.css` (editor) must look the same. BlockNote's own CSS is not in a
layer, therefore selectors there are doubled (`.bn-root.bn-root`) to win. The colors that the user can choose are
defined once, as `--doc-text-…` and `--doc-mark-…` in `document.css`; the editor's theme only refers to them.

Images are stored as attachments and referenced as `attachment:<id>`, never as base64.
Tests: next to the files, `tests/e2e/documents.spec.ts` and `tests/e2e/diagrams.spec.ts`; the format itself in `src/domain/document`.
