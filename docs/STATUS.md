# Status

_Last updated: 2027-01-01. It only has what is true now, because Git has the history. A test limits its length._

**Phase:** the app was rebuilt on 2027-01-01 around one idea of the user: everything is a concept ([the model](model.md), [decision 0025](decisions/0025-everything-is-a-concept.md)). Main, Draft and the Wiki are gone. **The website still shows the version from before,
with his old notes, until he says that the new one is to be published.** What was new last: `git fetch`, then `git log --first-parent -15 origin/main`, where each first line says what has changed for him. Look there first when he says that something is different since yesterday.

## What there is

Everything in `openspec/specs`. Two workspaces, **Tech** under `/tech` and **Life** under `/life`, separate except for the kinds of line, and alike, except that only Tech is practiced: folders with table views, concepts with a page, topics as a tree, fields of his own, knowledge graphs, mindmaps and free drawings on the page of a concept,
notes on words and nodes, lines between concepts, search, history and trash, several tabs and computers, backups. In "How it works" in the settings, he looks up what he has forgotten.

**Render** has pages of HTML at an address of their own ([decision 0020](decisions/0020-render.md)). They are private until he makes them public ([0028](decisions/0028-private-pages.md)), and private ones remember what he ticks and writes there ([0029](decisions/0029-private-pages-remember.md)); it is no workspace, and no AI gets in. He can also show the page of a single concept to others ([0027](decisions/0027-sharing.md)). Every AI that speaks the open standard MCP can be connected with the password. It sees everything, changes what he asks for except drawings, lines and the
status, and each job can be undone ([ai.md](ai.md)). Programs use everything with a key ([api.md](api.md)). `npm start` shows a version of the app on this computer with a folder of data ([maintenance.md](maintenance.md)).

## Now

**Next:**

1. He tries the new app on a local copy and says what he wants to be different. The UI will still change a lot.
2. When he says "publish": [a new database](deployment.md#a-new-database). Before that, GitHub's checks have to pass.
3. When he has looked at the new website: the old database, its files and its copies are deleted. The coordinator of 2027-01-01 has prepared it in `/root/haostudy-old`, with the export of his old notes (a single HTML file, also on his Windows computer). He copies by hand what he wants to keep.
4. Tests for what is new. He has decided to build without them first. [testing.md](testing.md) says where they are behind and which come first.
5. Only he can set up the budget alert at Cloudflare ([deployment-setup.md](deployment-setup.md#at-cloudflare)). It is not there yet.
6. In December 2027, the token ends with which GitHub publishes. Then he has to make a new one ([deployment-setup.md](deployment-setup.md#a-token)).

What the reviews of the project have left open is in the [backlog](BACKLOG.md) and, about security, in [security.md](security.md).

## Known limitations

- **The first shapes in a new browser profile** stop for 0.1 to 0.2 s, because Chrome prepares its graphics. When drawing is slow all the time, look at `chrome://gpu` first: without the graphics card, the dark theme alone takes half of every frame.
- It is made for a desktop window, down to about 1,000 pixels. Phones are not supported.
- The app does not start without a connection to its server. What is open goes on working, and is saved later.
- An open page shows a change of an AI or of another computer within 10 seconds, or at once when he comes back to it.
- "Undo all" can need more computing than Cloudflare allows for one request, when a job has created more than about 1,000 things, or in a note of more than about 100 paragraphs that
  he has changed since as well. Nothing is lost then, but it does not get further. The version history of the note has the earlier text.
- Texts above about 20 pages can take programs too long on Cloudflare's free plan ([api.md](api.md)). In the app, saving one of 100 pages comes close to the limit, and Cloudflare has tolerated it.
- The free plan stores about 33,000 records a day. Restoring a larger backup goes on the next day, when the same file is chosen again.
- Undo history ends when the app is closed. Ctrl+Z does not undo restoring an earlier text; the message and the history do.
- Files that nothing uses any more stay (9 GB for everything), also the HTML of pages that were replaced or deleted.
- The example content is invented and need not be correct. He never reads it.

## Things to know

- **Copies of his data:** the website is copied before each release, and Cloudflare can go back to every minute of the last 7 days. The app reminds of downloading a backup after a week. He has decided on 2026-12-29 that this is enough: do not propose a
  backup every night ([decision 0016](decisions/0016-merging-publishes.md)).
- The code is at https://github.com/ppaz0cush/haostudy, in public. Look for secrets, personal details and the address of the website in every commit before pushing.
- What goes wrong on the server is under Observability at Cloudflare.
- The clock of WSL may jump back by seconds. Never let times alone decide what is newer.
