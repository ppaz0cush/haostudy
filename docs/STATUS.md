# Status

_Last updated: 2026-12-31. It only has what is true now, because Git has the history. A test limits its length._

**Phase:** in daily use since 2026-12-26, on the website, which belongs to the user's own Cloudflare account. Everything that comes to `main` is published by itself. What was new last: `git fetch`, then `git log --first-parent -15 origin/main`, where each first line
says what has changed for him. Look there first when he says that something is different since yesterday.

## What there is

Everything in `openspec/specs` works, on the website and on a local server: concepts, questions and boards in tables or as cards in columns, with filters and saved views, long texts with drawings, templates that are pages themselves, boards as graphs or free drawings, which can be deleted with the concepts that are only on them, exploration,
practice with a clock, search in everything with filters and templates of them, history and trash, several tabs and computers, backups. A text can be read with its outline, and has **diagrams** beside it: several layers, with a note for each box. **Mindmaps** are boards or parts of a text, arrange themselves or stay as he puts them, and lead to concepts ([decision 0023](decisions/0023-mindmaps.md)).

There are three workspaces: the main one under `/main` ([decision 0019](decisions/0019-main-has-an-address.md)), **Draft** under `/draft` for ideas in life ([decision 0018](decisions/0018-draft.md)), and the **Wiki** under `/wiki` for system design, which only has texts
with their diagrams ([decision 0022](decisions/0022-wiki-and-diagrams.md)). **Tech** and **Life** are being built beside them, and are to take their place ([the new model](redesign/model.md)). The first two share the kinds of connection ([decision 0021](decisions/0021-shared-kinds.md)). **Render** has pages of HTML that everybody with the link can open, at an address of their own ([decision 0020](decisions/0020-render.md)); it is no workspace, and no AI gets in. Every AI that speaks the open standard MCP can be connected
with the password. It sees everything, changes what he asks for except drawings, and each job can be undone ([ai.md](ai.md), [decision 0017](decisions/0017-only-the-user-draws.md)). Programs use everything with a key ([api.md](api.md)).

`npm start` runs the same app on the user's computer, with its data in `~/.haostudy`, and tools look into the data of both, back it up and bring it back ([maintenance.md](maintenance.md)).

## Now

**Next:**

1. He works with his real notes, on the website only. Fix what he finds first. Then the [backlog](BACKLOG.md).
2. When he next uses "Undo all" in a long note, look with `wrangler tail` at how much computing that needs at Cloudflare ([testing.md](testing.md#performance)). Create nothing there only to measure it.
3. Only he can set up the budget alert at Cloudflare ([deployment-setup.md](deployment-setup.md#at-cloudflare)). It is not there yet.
4. In December 2027, the token ends with which GitHub publishes. Then he has to make a new one ([deployment-setup.md](deployment-setup.md#a-token)).

What the reviews of the project have left open is in the [backlog](BACKLOG.md) and, about security, in [security.md](security.md).

## Known limitations

- **The first shapes in a new browser profile** stop for 0.1 to 0.2 s, because Chrome prepares its graphics. When drawing is slow all the time, look at `chrome://gpu` first: without the graphics card, the dark theme alone takes half of every frame.
- It is made for a desktop window, down to about 1,000 pixels. Phones are not supported.
- The app does not start without a connection to its server. What is open goes on working, and is saved later.
- An open page shows a change of an AI or of another computer within 10 seconds, or at once when he comes back to it. Only on the own computer can an AI see what is on the screen.
- "Undo all" can need more computing than Cloudflare allows for one request, when a job has created more than about 1,000 things, or in a note of more than about 100 paragraphs that
  he has changed since as well. Nothing is lost then, but it does not get further. The version history of the note has the earlier text.
- Texts above about 20 pages can take programs too long on Cloudflare's free plan ([api.md](api.md)). In the app, saving one of 100 pages comes close to the limit, and Cloudflare has tolerated it.
- The free plan stores about 33,000 records a day. Restoring a larger backup goes on the next day, when the same file is chosen again.
- Undo history ends when the app is closed. Ctrl+Z does not undo restoring an earlier text; the message and the history do.
- On the website, files that nothing uses any more stay (9 GB for everything), also the HTML of pages that were replaced or deleted. On the own computer, `npm run tool -- clean-files` deletes them.
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not learn from it without verifying.

## Things to know

- **Copies of his data:** the website is copied before each release, and Cloudflare can go back to every minute of the last 7 days. The app reminds of downloading a backup after a week. He has decided on 2026-12-29 that this is enough: do not propose a
  backup every night ([decision 0016](decisions/0016-merging-publishes.md)).
- **Port 5180 of his browser** may still have something from the version before the server: never clear that origin or use it for tests. The app does not look at it any more, since he agreed on 2026-12-29. If he ever misses something from that time,
  the tag `before-server` opens it at the same address, and a backup that it makes can be restored.
- The code is at https://github.com/ppaz0cush/haostudy, in public. Look for secrets, personal details and the address of the website in every commit before pushing.
- What goes wrong on the server is under Observability at Cloudflare, or in `errors.log` in the folder with the data.
- The clock of WSL may jump back by seconds. Never let times alone decide what is newer.
