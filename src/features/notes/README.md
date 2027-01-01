# notes

Shows and edits every note of Tech and Life, whatever it is on: words, a block, a node of a drawing, an arrow or a line. `openNote` (`open-note.ts`) is all that others need; its comments say what is
guaranteed. `NoteHost` is mounted once by the shell, because there is one note at a time. A note is stored by whoever has opened it, in the thing that it belongs to, and never here.

Until package B has built it ([design](../../../docs/redesign/design.md#notes)), a note is a plain field with its Markdown.
