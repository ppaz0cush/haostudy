# 0010 A server on Cloudflare's free plan

Replaces the storage in the browser of [0001](0001-local-first-data-layer.md) and [0009](0009-backups-and-updates.md). What they say about
working in memory, saving in the background and backups still holds.

**Context.** The knowledge has to be available on several computers and must not depend on one browser. It has to cost nothing, and to
survive a change of the hosting company. There is one user, but the user has several tabs and computers open.

**Decision.**

- _One Worker with D1 and R2._ Hono for the routes, plain SQL for the database. It runs the same way on a developer's computer.
- _The app keeps everything in memory and saves in batches._ Nothing waits for the server while the user works.
- _One revision for the whole workspace._ A batch is only stored when the tab knows everything that was stored before. The tab merges,
  because only it knows what the user was doing. The details are in the README of `src/data`.
- _The browser keeps a copy of the metadata_ and only asks for what has changed since. Loading everything takes five requests one after
  the other, reads 20,000 rows, and with the data of many years 120,000: 40 starts would use up the 5 million of a day. The change log
  that keeps tabs up to date makes the copy reliable, and it is made from scratch once a day.
- _The browser stretches the password._ The free plan allows 10 ms of CPU per request; doing it properly takes 50. The server never sees the
  password, and stores a hash of the result.
- _Settings are not merged._ Appearance, behavior and the date of the last backup are the same everywhere. The last change of a setting counts,
  because it is one choice of one person. The browser keeps a copy, so that the app has its colors before the server answers. What
  belongs to one screen, such as filters, zoom and widths, stays in the browser.
- _Nothing is deleted on the way._ Every change is logged with the record as it was before, and texts have versions.

**Considered**

- _Drizzle:_ writes are bulk SQL over JSON, which its query builder does not cover. The migrations it generates rebuild tables with a
  switch that D1 ignores, so rows of other tables would be deleted or the migration would fail.
- _A revision for each record:_ needs fewer retries, but an operation changes many records at once. A review found several
  sequences in which half of one would have been stored.
- _Cloudflare's own sign-in (Access):_ needs an account with a third party for every sign-in, and does not work on a local server.
- _Leaving merging to the server:_ it would have to parse documents, for which it has no time, and would not know what an edit was
  based on after an answer got lost.

**Consequences.** Without a connection, the app keeps working with what is loaded, and keeps changes until there is one. It does not start
without a server. The free plan allows about 100,000 written rows a day, which daily work never needs, but two or three imports of
everything do. Only `src/data/server` and `server/` know Cloudflare; the database can be exported as SQL at any time.
