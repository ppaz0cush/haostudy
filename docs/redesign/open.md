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
- **F1 (records):** never run: repair of circles and leftovers from two computers, restoring one earlier value, backup and restore of the new records, sorting and practice with many concepts. Not measured:
  10,000 concepts with 20 fields. After a reload, a concept that is restored loses a topic that was deleted meanwhile, instead of getting the one above. Will fail: the checksum of `0022`, the missing
  `version-21` example, raw INSERTs in tests.
- **Not built, decided by the user for now:** table views as cards, the block `tableView` on a page.
- **To remove when he says so, after his check:** everything old (S), and from the list that he got: the old example content, the app on his own computer with "AI sees your screen", exploration, search
  templates, defaults for new records, changing dates by hand.
