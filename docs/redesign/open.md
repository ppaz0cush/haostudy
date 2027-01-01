# Open

What is unfinished or untested, by package, for the agent who tests and cleans up after the user has looked at the app. Nothing may be published before this list is empty.

- **All:** built without tests since 2027-01-01 16:41. `npm run check`, the scenarios and the tools project have not run since the frame (F0), where all of them passed.
- **Old data:** the user moves his notes by hand (2027-01-01 16:49). So nothing converts them, and the packages F and L of the design are dropped. Main, Draft and the Wiki stay until he says that he
  has moved everything. Whatever is published must still let him read them.
- **Order of what is left:** tests for everything new, server and AI (E), surroundings (G), removal of everything old (S).
- **U (uses):** no comparison of the SQL with TypeScript by random texts and drawings; not measured with 10,000 concepts; not tried: a second tab or computer, no connection, Excalidraw and mindmaps, Life,
  deleting for good. Will fail: the checksum of `0022`, formatting, unused exports, `src/data/uses.test.ts`.
- **F0:** nothing writes `converted_from` and `start_revision`; they can go when nothing converts.
- **U, second part (search, commands, trash, settings):** practice not started from a command; moving topics, fields and choices, earlier values in the history and the topic filter of the search not
  clicked; Life not opened. A hit in a drawing does not say which node. The search finds notes in Excalidraw only when its `plainText` has them.
- **N (notes):** old tests need changes (`NoteHost.test.tsx`, `unknown-content.test.tsx`, perhaps the writer of Markdown). Not tried: what an AI sends and reads, readable backups, Firefox, reduced motion.
  `src/data/simulation` writes no notes.
- **C (drawings):** no tests except those of `src/domain/graph` and `drawn-nodes`. Not measured: a graph with 300 nodes. Not tried: two tabs or computers in one drawing, no connection, Life, Firefox, images in
  Excalidraw while going back, groups and turned shapes with signs, pasting between graphs and into Excalidraw, a drawing that is opened from the panel beside another one, the stored SVG in a backup. An AI cannot read
  what is on a graph: `server/drawings/describe.ts` refuses it, and has no notes of the other two kinds. In Excalidraw, Ctrl+Z takes a concept off again, and the page that was made for it stays. A note that
  is changed on the page is no step for Ctrl+Z. A concept is on a graph only once. Arrows and lines of a mindmap get their note from the menu. Keys are on the canvas, and not in the list of shortcuts. Will fail:
  `open-concept.test.tsx` perhaps, `DrawingView.test.tsx` perhaps, formatting, unused exports.
- **B (page of a concept):** no tests. Not tried: without a connection, two computers, Firefox, only the keyboard, very long names and texts, "Only this section", a field of his own added with "+" on the page,
  the other entries in the menu of a line, another type from the menu, going to the passage from "Appears in", pages in Life. A question in a template is the same one on every page that starts with it, and has no
  line to these pages; the same in a copy. A question made in a text, or a concept made with "@", is a step of its own for Ctrl+Z outside of the text. "Used in" counts a question that is on a page twice, as a line and as a place.
  Will fail: `plugged-in.test.tsx` and the tests of `vocabulary.ts` and of the editor's blocks, because of the block `question`; formatting; unused exports.
- **F1 (records):** never run: repair of circles and leftovers from two computers, restoring one earlier value, backup and restore of the new records, sorting and practice with many concepts. Not measured:
  10,000 concepts with 20 fields. After a reload, a concept that is restored loses a topic that was deleted meanwhile, instead of getting the one above. Will fail: the checksum of `0022`, the missing
  `version-21` example, raw INSERTs in tests.
- **A (folders, tables, fields, filters):** no tests; `TableViewActions.test.tsx` was adapted and never run. Main, Draft and the Wiki were not opened after changes in the shared table, `OptionPicker`, `InlineEdit`,
  `LinkFilter` and `DateFilterButton`. Not tried: a text that another tab changes while it is being edited, circles of folders or topics from two computers, no connection, typing Vietnamese. Worth a test first:
  `setValue` with a deleted choice, `NewRow`, `ValueInput`, several concepts with different topics, order after dragging. Measured only in the development build. Missing: the name column does not stay when the
  table is scrolled sideways, order of choices, keys for type and own fields; "Used in is 0" counts only lines until the server has answered; at 1,000 pixels with the panel open the table is very narrow.
  `layout.groupBy` is stored and nothing shows it.
- **D (practice, deleting, example content):** no tests. Not tried: deleting several concepts of which some have drawings, another tab that changes something while the dialog is open, practice with thousands, without a
  connection, and with a concept that is deleted meanwhile. Right after drawing, deleting may not ask, because the app does not know the drawing yet; nothing is lost. Old versions of a page together with its
  drawings are not built.
- **N, second part:** after "Make it a concept" is taken back, one more Ctrl+Z seems to do nothing. Not tried: taking it back after somebody has written on the new page, notes in mindmaps and Excalidraw. Pasting a copied
  picture logs `ERR_UNKNOWN_URL_SCHEME` once.
- **M (How it works):** no tests; the new entries for `settings` in `.dependency-cruiser.cjs` are unchecked. A test should say when a ready-made field, type or block has no meaning there. Names of fields and buttons inside
  the sentences are written by hand. Not clicked through: copying and moving notes, moving and deleting topics. Package E has to change the chapter "ai" and `FIELDS.status.by`: **at present an AI can still set the
  status, which the model forbids.** One 409 in the console while the example content was added in Life, reason unknown. `openspec` says nothing about this page.
- **D, second part (way back to practice, keys, the word "line"):** the keys of the table in the help come from the code and were not pressed. Not looked at: the dialog for restoring a backup and the AI activity with the
  new word. Exploring in Tech and Life has no button that leads to it, only an address, and its menus are those of the old workspaces; the user may remove it anyway.
- **Not built, decided by the user for now:** table views as cards, the block `tableView` on a page.
- **To remove when he says so, after his check:** everything old (S), and from the list that he got: the old example content, the app on his own computer with "AI sees your screen", exploration, search
  templates, defaults for new records, changing dates by hand.
