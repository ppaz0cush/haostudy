# notes

Shows and edits every note, whatever it is on: words, a block, a node of a drawing, an arrow or a line. `openNote` (`open-note.ts`) is all that others need; its comments say what is
guaranteed. A note is stored by whoever has opened it, in the thing that it belongs to, and never here. What it can have, and how it is stored: `src/domain/notes`.

- **Call `openNote` as soon as the mouse or the focus is there.** How long it takes until the note appears, going from one to the next, and closing are only decided there, so it feels the same everywhere.
- `NoteHost.tsx` is mounted once by the shell, because there is one note at a time. `note-place.ts` knows where the anchor is, also when an editor has drawn it anew.
- `note-view.ts` is the field: an editor of its own (ProseMirror) in which each line of the note is one line. The note is shown in the same field, which only becomes editable with a click, so nothing moves. It
  is loaded on demand; until then, and where a note can only be read, `NoteText.tsx` shows it with the same look.
- "Point to a concept" is a button here, but what it does belongs to whoever has opened the note (`onPoint`). The note is stored and closed by then, and can be opened again when nothing was chosen.
- No key leaves the note except for those in `KEYS_OF_APP`, because a drawing behind it listens to the whole page.
- Above its anchor, the buttons are at the top, so that the text stays where it is when somebody clicks into it.
