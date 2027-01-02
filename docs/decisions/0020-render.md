# 0020 Pages of Render have an address of their own, and are no knowledge

**Context.** The user had a site of its own for HTML that AIs make for him, such as visualizations of Kafka (`itv-visualizer`). He wants it in HaoStudy as another tab, completely separate (2026-12-30). Everybody who has a link should be
able to open the page in the whole window, without a password and for good: he does not want to renew a domain. He does not need earlier versions, undo or a trash there. He wanted no AI to get in at first, when every page was open to everybody, and decided on 2027-01-02 that an AI can do there what he can, except making a page public.

_Since 2027-01-02, a page is private until he makes it public: [0028](0028-private-pages.md). The list also has the concepts that he has shared, and no archive any more: [0031](0031-render-lists-what-is-public.md)._

**Decision.**

- _An address of its own for the pages,_ `render.<name>.workers.dev`. It is free, and lasts as long as the account at Cloudflare and its name. A page can run any script. At the address of the app, it could do everything that the user can.
- _A second Worker that only passes on_ (`server/render/door`). An address at `workers.dev` belongs to one Worker, so the pages need another one. It has no data and no files: it asks the entry `Pages` of HaoStudy (`server/index.ts`), which knows the HTML of a page
  and nothing else. Both are published together, HaoStudy first.
- _No third workspace._ A page is no record: it has no connections, history or trash, and is not in the search. One table (`render_pages`), four routes, and the storage for files that is there. The version of the data
  format does not change, and nothing that keeps his notes had to.
- _A page of its own in the app,_ `render.html` at `/render`, beside `/main` and `/draft`. It loads none of his notes, and the workspaces load nothing of it. The sign-in and the look are the same.
- _The session counts only for requests of HaoStudy itself._ For a browser, both addresses belong to the same "site", so `SameSite` does not hold the cookie back: a page that asks HaoStudy for something sends the session along. The server looks at `Sec-Fetch-Site`, and at
  `Origin` where a browser does not send that (`requireOwnOrigin` in `server/auth/access.ts`). Tried with a hostile page in Chromium and Firefox. A page could not read or change anything before either, but the server did the work.
- _Inside of HaoStudy, the HTML is only a file:_ the app downloads it like any other one, never as a page.
- _Deleting and replacing are final,_ and ask first.
- _An AI or a program with a key_ lists the pages, reads and changes them, when he asks for it (`server/render/programs.ts`). What it adds is private. It cannot make a page public or private, nor change the link of a public one, because others may have it. It replaces HTML only when it has read what is there, and its tools ask for his clear word.
  Its job notes how each page was, so "Undo all" brings back also what would be final in the app: the HTML is still in the storage, and what he had ticked is kept as long as the job can be undone. A page that the job has added stays when he has ticked something on it or made it public since.

**Considered.**

- _Pages at the address of the app, in a frame that takes away their rights:_ what they store is lost each time, many libraries fail in it, and one mistake in the headers opens the notes. He also wants nothing around a page.
- _A domain of his own:_ the best separation, because it is another site. But it has to be renewed every year, and all links end when he forgets that.
- _The site from before, beside HaoStudy:_ another password, design and program to look after, for the same person.
- _The files in a public storage (R2):_ its free address is only for development and slowed down, and a list, links and "there is no page" would still need a server.

**Consequences.**

- The links are always those at `workers.dev`, also when the app is opened at another address. A release finds them beside `HAOSTUDY_URL` and refuses an app that has only a domain of its own ([setting up](../deployment-setup.md#your-own-domain-if-you-want-one)).
- Whoever opens a link uses up requests of the 100,000 a day that all his projects have together.
- Links can be guessed, and from one of them follows the address of HaoStudy. The password protects that, not a hidden address. What else is accepted: [security](../security.md#open).
- The HTML of a page that was replaced or deleted stays in the storage like every file that nothing uses any more, and nobody can open it there.
- After going back to a version from before, the links do not work until the newer one is back.
