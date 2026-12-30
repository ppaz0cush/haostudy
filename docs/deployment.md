# The website

How HaoStudy gets to the internet, on Cloudflare's free plan, and how to go back. Cloudflare runs the app and its server, keeps the database (D1)
and the files (R2). GitHub checks every version, and publishes what comes to `main`. What was needed for that once: [deployment-setup.md](deployment-setup.md).

| Address                                    | For whom                   | What it is                                                                                                                                 |
| ------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `https://haostudy.<name>.workers.dev`      | You, with your password    | The app, with Render at `/render`, and what AIs and programs use                                                                           |
| `https://render.<name>.workers.dev/<link>` | Everybody who has the link | One page of [Render](decisions/0020-render.md), and nothing else. A small Worker of its own (`server/render/door`) that asks the first one |

**Where it is.** The address and the numbers of the account and the database are in `~/.config/haostudy/website.env` on the computer of the user, and
not here, because this repository is public. Wrangler, Cloudflare's tool, is signed in there for all projects of the user.

## Your data

In the app that you use now, open _Settings, Data and backup_ and download a backup. In the published app, restore it: on the first page, or later in
the same place. What was in the published app before stays there under _Earlier data_. The app on your computer keeps its data, but the two do not know of
each other: from now on, use only one. The backup of a version from before December 2026 has neither your preferences nor its _Earlier data_, which has a download of its own.

**Whether everything has arrived** is known when every value was compared: `npm run tool -- compare <backup>.zip https://<address>` with a key of the app
([how](backup.md#the-published-app)), or with a stored copy of the database (`.sql`) instead of the address, which needs no key. What the dialog says before restoring belongs to it as
well: the comparison applies the same repairs to both sides.

## The first password

The published app never lets a password be chosen in the browser: whoever finds the address first could do that. In the folder of the project,
run `node tools/release/password.ts`. It asks for the password without showing it, and sets it. The same sets a new one when you have forgotten
it: all browsers have to sign in again, AIs and keys stay connected, and no data changes. In the app, _Settings, Account_ changes it as well.

Where nobody is signed in to Cloudflare, the command prints three lines instead. Open _D1 SQL database, haostudy, Console_ there, paste and execute
them; if the console takes only one at a time, one after the other. Once a stored backup was restored, the app uses another database, for
example `haostudy-restored`. In the old one, the lines work as well, but change nothing for you. _Workers & Pages, haostudy, Bindings_ names the
one that the app uses.

## How a release works

**Merging into `main` publishes, and nobody is asked again.** When "Check" has passed there, the workflow "Deploy" starts by itself. When it has not, nothing is
published and the website stays as it is. When several changes arrive together, only the newest is published, with all of them in it. A change is finished
when the website has it, about three minutes after the merge: "Deploy" is green, and `/api/v1/health` there names its commit or a later one.

It builds the app, copies the database into `haostudy-backups`, tries the migrations with that copy, applies them, publishes the app, and opens it like a visitor: is it
the expected version, is it protected, does it refuse strangers? Last comes the public address of Render, which is looked at in the same way. It says what it does and prints nothing private. All of it takes one to two minutes. The
last part of that is waiting: for some seconds, only a part of Cloudflare's computers has the new version. Single files can need up to a minute
longer. A page that stays empty in that minute works as soon as it is loaded again, because no browser remembers that a file was missing.

Every step starts only when the one before has worked. When one fails, the message says what is true now and how to go back. When only the last one fails, HaoStudy works, links to pages of Render may not, and nobody has to go back. Nothing goes
back by itself, because only you know whether something was written since.

The app can stay open. While Cloudflare copies the database, saving waits for a moment. When something is saved during the copy, it is not exact and is made
again, for up to some minutes; whoever writes without any pause for that long stops the release, and nothing has changed then. An open page goes on working, and
asks to be loaded again when it needs something that the new version does not have. What was written is still there afterwards.

**The commit on `main` gets its text at the merge:** `gh pr merge --squash` takes the title and the description of the pull request, so they have to say at the end what is different. Other words: `--subject 'feat(boards): …' --body '…'`. When they tell GitHub to leave
out its checks, for example with `[skip ci]`, nothing is checked and nothing is published.

**By hand:** _Actions, Deploy, Run workflow_ at GitHub publishes the newest commit once more, for example after a failure. `npm run release` does the same from the
computer of the user when GitHub cannot. It refuses what is not on `main`, or was not checked with success.

## Going back

These are two different things. Most problems only need the first.

**An earlier version of the app** leaves your data alone. At Cloudflare: _Workers & Pages, haostudy, Deployments_, choose the version,
_Rollback_. This takes seconds, and the last 100 versions are there. The earlier version then works with the present database. Every
migration leaves room for the version directly before it ([database.md](database.md)). Before you go back further, ask an agent whether
that fits, and never go back to a version from before a change of the database id: it would open the old database.

**Links to pages of Render** do not work with a version from before there was Render, and work again when the newer one is back.

It does not end the connections of AIs. Versions from before 2026-12-28 refuse them and do not show them, and they work again when the newer one is back. Whoever goes
back because he does not trust an AI disconnects it first, in _Settings, AI access_.

Before that, every open tab has to say that everything is saved: when the newer version stores more, the earlier one cannot read what a tab had not saved yet, and
keeps it aside until the newer one is back. And the next merge publishes again what you went away from, so it has to be taken back on `main` as well before anything else is merged: your order to go back includes that. A migration and what is stored have to stay, or every
release is refused: [how](maintenance.md#going-back-when-an-update-was-bad), but with `node tools/release/back-up.ts` for the copy.

**An earlier state of the data** removes everything that was saved since. Only when data is damaged or gone, and first look at the _History_
of the document and at _Earlier data_ in the settings. Download a backup of the present state before.

| What there is                | How far back                    | What it brings back                          |
| ---------------------------- | ------------------------------- | -------------------------------------------- |
| Time Travel at Cloudflare    | Every minute of the last 7 days | The database, in its place. It can be undone |
| `before-release/` in storage | Every release, for good         | The database, as a new one next to the old\* |
| `by-hand/` in storage        | When an agent made one          | The same                                     |
| Backups from the settings    | When you made one               | Everything including images, on any computer |

\* What it writes counts for the [daily limit](#costs-and-limits), about two rows for each one in the copy: 32,675 rows wrote 66,841. More than
45,000 rows do not fit into a day on the free plan. The release names their number.

The first three are commands, so [an agent has to do it](#working-on-it-by-command). They contain no images: those stay in `haostudy-files`,
where a file is never changed. All of them are in the same Cloudflare account. **Only the backups that you download survive the loss of
that account.**

## Working on it by command

**What has to be true:** the user has asked for it in this conversation, and knows what will be missing afterwards. There is a copy of the present state.
No key, no password and nothing that he has written appears in an output. Copies that were made for looking are deleted, and an old database stays until he
says otherwise.

**What cannot be guessed:**

- Only "Deploy" and `npm run release` publish. `wrangler deploy` would leave out the backup and the checks. `node tools/release/smoke-test.ts https://<address>` checks any
  address, and `node tools/release/back-up.ts` stores a copy at any time.
- Wrangler is signed in on the user's computer for all of his projects, so never sign it out. Run it in an empty folder outside of the project and with
  `--name haostudy`: inside, it reads `wrangler.jsonc`, whose database id leads nowhere on purpose. Without a terminal, it answers its own questions with yes.
- **An earlier version:** `wrangler rollback <version> --name haostudy`. The release has named it, and `wrangler deployments list` names all with their time and commit (`Commit abc1234`), so Git says what is different and whether the data have changed. For 16 seconds
  afterwards, old and new computers answer in turns.
- **An earlier moment:** `wrangler d1 time-travel info <database> --timestamp <in UTC>` names the bookmark, and `restore --bookmark` prints the one that undoes it. It
  writes no rows. Browsers notice it and load everything again.
- **A stored copy:** get it with `wrangler r2 object get haostudy-backups/before-release/<name>.sql.gz --remote`, unpack it, and put it into a new database with
  `wrangler d1 execute <name> --remote --file backup.sql`. `npm run tool -- integrity --from backup.sql` looks for damage before. Then the new id goes into
  `website.env` and into the secret at GitHub, and a release follows. An import that a daily limit has stopped does not go on: `wrangler d1 info <database>` says how much each project has written
  today.
- **Which database is in use:** `haostudy`, until a stored copy was restored. `wrangler versions view <version> --name haostudy --json` shows its id.
- `wrangler d1 export` is no backup: it damages texts with a line break and the characters `\n`, which is common in code, and long ones cannot be read back.
- **The public address of Render** is the Worker `render`, with the same commands and `--name render`. It has no data. When a page cannot be shown, look at `haostudy` as well: that one answers, and its logs have the reason as `public_page_failed`.
- `wrangler tail haostudy --format json` shows every request with `outcome` and `cpuTime`. Each answer has the header `X-Request-Id`, and its entry in the logs the same
  as `requestId`.
- What was changed by SQL, no browser notices by itself ([database.md](database.md#changing-data-with-sql)).

All of this was done at Cloudflare on 2026-12-26 with the complete demo content. Nobody has seen yet what an answer looks like when a daily limit is reached: the app expects status 429 or the number 1027. Do not cause it on purpose, because it stops the
user's other projects as well.

## A complete backup on your computer

Besides the one from the settings, an agent can make one that also has the history, the trash and the files: with a key of the app (_Settings,
AI access_) and `npm run tool -- backup --from https://<address>`, see [backup.md](backup.md). It restores the backup on trial and compares it with the
website. For the demo content, this took half a minute.

## When a migration fails

The new version was not published, and the app keeps running as before. Your data is as it was, so there is nothing to go back to. The message
of the release says which of these it was:

- **"This happened with a copy of the data."** The database itself was not touched. The file cannot be applied to your data, or would lose or change something in it, and
  the message says what.
- **"All migrations were applied, only the answer got lost."** The connection broke at the last moment. Start the release again.
- **It names a file that failed.** Nothing of that one was applied. If several were waiting, the ones before it stay.

For the first and the last, an agent finds the cause with a copy of the real data: the backup of this release, which the message names. Migrations that only fail with
real data are the reason why the backup comes first. A file that was never applied may be corrected ([database.md](database.md)).

## Investigating problems

- **The app does not open:** `https://<address>/api/v1/health` says which version runs and whether the database answers.
- **It does not open in one browser, but in a private window it does:** delete the cookies of `workers.dev` in the settings of that browser. A page of Render can have filled them. You have to sign in again then.
- **Something fails in the app:** _Workers & Pages, haostudy, Observability_ has the errors of the last seven days. They contain no text of
  yours, and Cloudflare keeps no list of the addresses that were asked for. Note the time and what you did, so that an agent finds the entry.
- **Something fails, and there is no entry:** the server was stopped because it needed more computing time than the free plan allows. That
  is only counted, under _Workers & Pages, haostudy, Metrics, Errors by outcome_.
- **Error 1027, or nothing can be saved until the next morning:** a daily limit was reached, see [Costs and limits](#costs-and-limits).
- **A release failed:** its last message says what is true now.
- **A strange sign-in:** _Settings, Account_ lists all browsers and signs them out. Or set a new password as above. AIs and keys stay
  connected then, so look at _Settings, AI access_ as well, and disconnect what you do not know.
- **"Too many wrong passwords" although you have tried none:** somebody else tries them. Browsers in which you have signed in before are
  not affected. In a new one, wait for as long as the message says. Setting a new password as above lets everybody try again at once.

## Costs and limits

Nothing, as long as you stay below these. Only R2, the storage for files and backups, can cost anything at all: for more than 10 GB, and for
more than 1 million writes or 10 million reads of files a month, where those that fail count as well. The app therefore refuses new files at 9 GB,
also when many arrive at once. The rest is for the backups, which it does not count: look at them when files come close to that. The number of
reads and writes there is far from what one person needs, and nothing limits it, so the budget alert is there for both.

The daily limits and the storage count for all projects of the account together. At a daily limit the app stops until 00:00 UTC. Restoring a backup that needs more than a day goes on when you restore the same file again the
next day; your present data stays in use until it is complete. A full database saves nothing new until something is deleted.

| Free at Cloudflare                   | HaoStudy                                                                                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 100,000 requests to the server a day | A few when it opens, then one for each save, image or pause while searching, and one every 10 seconds while it is visible: 3,000 in 8 hours. One each time that somebody opens a page of Render |
| 100,000 rows written a day           | Restoring the demo content, 13,000 rows, needs about 27,000                                                                                                                                     |
| 5 million rows read a day            | Demo content: 17,000 for a new browser, up to 8,000 for a search in texts, so 600 searches. An AI that reads every concept and question of it once: about 300,000                               |
| 500 MB for the database              | The complete demo content needs 6 MB                                                                                                                                                            |
| 10 GB for files and backups          | A backup of the demo content needs 0.7 MB                                                                                                                                                       |
| 10 ms of computing per request       | Usual requests need 3 ms there, a few up to 17, and none was stopped ([measured](testing.md#performance))                                                                                       |
| 64 MB for the server program         | 0.4 MB, started in 0.03 s of 1 s allowed                                                                                                                                                        |

GitHub is free for public repositories. A private one has 2,000 minutes a month, by our estimate enough for 50 pushes.

## What protects the app

- **One door for the notes.** Versions get no preview addresses, because each would lead to the same data. A search engine
  finds nothing, and no other website can show the app inside of its own page.
- **Another door for the pages of Render,** which everybody can open and which can run any script. They are at another address than the app, so the browser keeps both apart. Through that address, nothing of the app can be
  reached, and the session of the app does not count for what a page asks ([why](decisions/0020-render.md)).
- **Only its own code.** The browser runs no code except for the files of the app (`Content-Security-Policy` in `public/_headers`). Text that was pasted cannot
  smuggle any in. The scenarios fail as soon as the browser reports a violation.
- **An AI gets in only with your password,** also in a browser that is signed in. The page for it names the website that gets the answer
  ([what protects it](../server/connect/README.md#what-protects-against-what)).
- **No contact to others,** except for images, videos and audio that you have linked, and for the website of an AI that you are connecting. The
  server asks that one, once and after your password, what the AI is called. When an AI links an image, it becomes a link that you have to click,
  because its address could contain your notes. The browser is told not to look up the addresses of links in advance.
- **No accident.** The configuration in the repository leads to no real database, so a deployment past the release fails. A build for a local
  server, where the first visitor chooses the password, is refused.
- **No loud logs.** The logs of a public repository are public. They name the number of rows in a backup, but no content, no address and no key.

The policy has three exceptions, because the app does not work without them:

| Exception                                    | Reason                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Styles inside of the page                    | The editor, the drawings and the graph create them while they run                                                    |
| Images, media and requests to other websites | Linked images are shown, and pasted ones are fetched in order to keep them                                           |
| `unsafe-eval` for one worker                 | It makes fonts smaller for drawings. Only its own file may do that, and it sees fonts and characters, not your texts |

Only the page `/connect` can talk to a window of another website, the one that has opened it (`Cross-Origin-Opener-Policy`). An AI opens it in a small
window and waits for that, and would believe otherwise that you have closed it.

`index.html` and `render.html` contain the same small script, which sets the theme before anything is visible. The policy has its hash. After a change, a
test names the new one.
