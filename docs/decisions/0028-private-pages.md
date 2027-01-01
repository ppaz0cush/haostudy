# 0028 A private page of Render opens with a pass, and is a stranger for every other page

**Context.** Until 2027-01-02, every page of Render was public. He has roadmaps and notes of his own among them, and decided that new pages are private, that those from before stay public, and that archiving only tidies ([the model](../model.md#sharing)). He wants to open a private page by a click in HaoStudy, at its readable link.
But the public address must never know his session, and all pages are at this one address and run any script, also from a CDN. Each of them can ask for every other one, and the browser sends along what it has for that address.

**Decision.**

- _Private is what is not in `public_links`_ ([0027](0027-sharing.md)). New pages are not, and nothing puts them there but "Make public". The migration has put in those that were there before.
- _The app fetches a ticket and the door gives a pass for it_ (`server/render/passes.ts`). The ticket stands in the address, so it is valid for a minute and once, and disappears from it. The pass is a cookie that no script can read and that the browser sends only to the address of this page. It opens this page and nothing else, neither
  another page nor the app, and ends with the session in which he has asked for it. The database has only hashes of both.
- _The app opens the tab itself,_ at `/render#open=<link>`, and that page fetches the ticket and goes on. So no browser blocks it, the middle button works, and when he has to sign in first, he comes to the page after that. In a text, the link stays the address of the page, and only a click on it goes this way.
- _Only a browser that opens a tab gets a private page_ (`Sec-Fetch-Mode`, `Sec-Fetch-Dest`). A script of another page gets "There is no page at this address", although the browser has sent the pass. No script can change these two.
- _A private page has an origin of its own,_ by `Content-Security-Policy: sandbox` without `allow-same-origin`. So a page that opens it in a window, or that it opens, cannot read it. The browser keeps nothing of it (`no-store`), where another page could look.

**Tried** with what AIs put into such pages, in Chromium: React, Babel, Alpine, Tailwind, Chart.js, D3, Mermaid, three.js, fonts from Google, workers, downloads, `alert` and `print`, links in new tabs, changing the address. All of it works as on a public page, except what the browser would have stored: `localStorage`, cookies and IndexedDB
are refused. `tests/e2e/render.spec.ts` attacks a private page from a public and from another private one.

**Considered.**

- _Another address for private pages:_ a third Worker. They would still share it with each other, and the link would change with "Make public".
- _Private pages in HaoStudy itself, in a frame:_ nothing has to be given to another address. But a mistake in one header opens all his notes to any script, and he wants nothing around a page.
- _Checking the session at the door:_ simple, and then any page at that address could use it.

**Consequences.**

- A video of YouTube that is built into a private page stays empty: what is inside of it has no storage either, and YouTube needs that. In a public page it works, and a link to it works everywhere.
- A link from one private page to another one only works when he has opened that one from HaoStudy before, in this browser.
- Somebody who writes the address of a private page into the browser, and has never opened it there from HaoStudy, reads that there is no page, also when it is he himself.
- A version of the app from before this one shows every page to everybody that is in its database. The one that was on the website until then has another database ([publishing](../deployment.md#going-back)).
