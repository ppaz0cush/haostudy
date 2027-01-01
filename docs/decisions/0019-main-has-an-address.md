# 0019 The main workspace has an address of its own, and only its pages have moved

_Since January 2027, Tech has the place of the main workspace, under `/tech`, and there is no Draft ([0025](0025-everything-is-a-concept.md)). That its API is at the root, and that texts contain addresses without a workspace, still holds. What was below `/main` leads to the beginning of Tech._

**Context.** Draft is under `/draft`, and the main workspace was at the root, so its addresses did not say where they lead. The user wants them to look alike: `/main/questions` and `/draft/knowledge` (2026-12-30). The
old addresses are in his bookmarks, in his texts and drawings, in chats with AIs and in what programs have noted. AIs that are connected and his own programs know the addresses of the server by heart.

**Decision.**

- _Every page of the main workspace is under `/main`._ `BASES` in `src/domain/spaces.ts` is the only place that knows where a workspace has its pages and where its API. Only `/main` or `/draft` as a whole part of the path is a workspace, so
  `/mainland` is none.
- _Whatever is no page stays where it was:_ `/api/v1` and `/draft/api/v1`, `/mcp`, the sign-in with `/connect`, `/computer`, files and assets. Nobody has to connect anything again.
- _An address from before works for ever._ The app puts `/main` in front before its router starts (`src/app/old-addresses.ts`), in place of the old entry in the history, so that "Back" does not lead here again. It does the
  same when somebody goes back to an old entry in a tab that was open during the update.
- _What is stored has no `/main`._ Links in texts and drawings stay as they always were, `/concepts/<id>`, and a link with `/main` loses it when it is stored (`storedLink` in `src/domain/document/links.ts`). Its visible words
  stay as they were written. A path that begins with `/main` in a text of Draft keeps it, because nothing else says there that it leads out of Draft.
- _Whoever reads an address understands every form:_ with and without `/main`, with and without the website in front. Without a workspace, a path means the one in which it is written, and a whole address the main one.
- _Whoever gives one away writes it in full:_ "Copy link", new tabs, and every `url` for AIs and programs.

**Considered.**

- _A redirect by the server:_ it does not see what comes after `#`, which is the passage in a text. The files of the app are also answered before the server is asked, and asking it each time would count against the free plan.
- _Moving the API as well:_ it would look tidier, and every program, key and connected AI would have to be changed for it.
- _Converting the stored links:_ it would change every text of his for something that he does not see, and the version from before would not understand them.

**Consequences.**

- The website can go back to the version from before. All links in texts and drawings of the main workspace work there. Only an address with `/main` that was bookmarked or copied in the meantime says "not found", until the newer version is back.
- `src/app/old-addresses.ts` looks as if it could be removed one day. It cannot.
- A new route of the server must not begin with `/main`, and a new page needs nothing: the router adds the workspace.
