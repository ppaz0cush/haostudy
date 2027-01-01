# 0027 What is public stands in one list, and strangers get only what is named

**Context.** The user wants to show single pages of his notes to others, by a link and without a password (2027-01-02, [the model](../model.md#sharing)). Until then, nobody else could read anything of his knowledge, and only the pages of
[Render](0020-render.md) were public, all of them. Now a mistake shows something to strangers that he has written for himself, and nobody would notice it.

**Decision.**

- _One table says what is public,_ `public_links`. What is in it is public, and everything else is private, for the door as well as for the app. Each row has a link, a kind and what it opens. Another kind is one more entry in `server/public/kinds.ts`, and the table and the door
  stay as they are.
- _The public address of Render is the door for everything._ It has no data, no session and no files of its own, and what is at it cannot reach HaoStudy. What is private gets exactly the answer of what does not exist, after exactly the same look into the database.
- _The server sends what is named, and nothing else._ For each kind of block, each style and each thing on a drawing, somebody has decided whether strangers get it (`server/public/concept`). What the app gets one day is missing there until somebody allows it, and the compiler and a test ask for
  that. Nothing is sent and then hidden. In the end, every id that is not public is taken out of the words as well.
- _It is always what is saved at that moment._ There is no copy, and nobody may keep the page. Files and drawings are asked for by the page that shows them, and each request looks again whether it still does.
- _The database ends it,_ with triggers: deleting a concept, and putting data aside. So no way of deleting can forget it, and what comes back from the trash is private.
- _The page for strangers is built from the readers of the app_ (`reader.ts` of a feature), without the store, the sign-in and the editors. `.dependency-cruiser.cjs` refuses everything else there.

**Considered.**

- _A property of the concept, such as `isPublic`:_ simple, but it would be in backups, the history and the undo of an AI, and each of them could make something public again that he has closed.
- _A copy that is made when he shares:_ nothing could get out by accident later. He wants others to see what he goes on writing.
- _Sending the stored picture of a drawing in Excalidraw:_ faster for the visitor. But it has the addresses of concepts in it, and can be older than the drawing. So the browser of the visitor draws it, which loads 2 MB for a page with such a drawing.
- _Links that cannot be guessed:_ the id of a concept has 12 random letters and digits, so it is one. Those of the pages of Render can be guessed, because he chooses them.

**Consequences.**

- Whoever has a link can pass it on, and keep what he has seen. Stopping only closes the door.
- A page says to others what he writes in it from then on, so it says "Shared" at its top.
- What is public is in no backup. In an installation that is restored, everything is private.
- A name in a graph is shown, also when its concept is private. That is what he sees there as well. So is every line between its concepts, with its words and its note, also one that he draws on a private page later: a line exists once. He is told when he shares it.
