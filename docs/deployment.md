# The website

How HaoStudy gets to the internet, on Cloudflare's free plan, and how to go back. Cloudflare runs the app and its server, keeps the database (D1)
and the files (R2). GitHub checks every version, and publishes what comes to `main`. What was needed for that once: [deployment-setup.md](deployment-setup.md).

| Address                                    | For whom                                     | What it is                                                                                                                                                                                                       |
| ------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://haostudy.<name>.workers.dev`      | You, with your password                      | The app, with Render at `/render`, and what AIs and programs use                                                                                                                                                 |
| `https://render.<name>.workers.dev/<link>` | Everybody who has the link of what is public | One page of [Render](decisions/0020-render.md), or the page of a concept that is [shared](decisions/0027-sharing.md), and nothing else. A small Worker of its own (`server/render/door`) that asks the first one |

**Where it is.** The address and the numbers of the account and the database are in `~/.config/haostudy/website.env` on the computer of the user, and
not here, because this repository is public. Wrangler, Cloudflare's tool, is signed in there for all projects of the user.

## Your data

It is only there, and in the backups that you download ([backup.md](backup.md)). **Whether a backup was restored completely** is known when every value was compared:
`npm run tool -- compare <backup>.zip https://<address> --content`, with a key of the app.

## The first password

The published app never lets a password be chosen in the browser: whoever finds the address first could do that. In the folder of the project,
run `node tools/release/password.ts`. It asks for the password without showing it, and sets it. The same sets a new one when you have forgotten
it: all browsers have to sign in again, AIs and keys stay connected, and no data changes. In the app, _Settings, Account_ changes it as well.

Where nobody is signed in to Cloudflare, the command prints three lines instead. Open _D1 SQL database, haostudy, Console_ there, paste and execute
them; if the console takes only one at a time, one after the other. There can be several databases, and in the wrong one the lines work as well, but change nothing for you. _Workers &
Pages, haostudy, Bindings_ names the one that the app uses.

## How a release works

**Merging into `main` publishes, and nobody is asked again.** When "Check" has passed there, the workflow "Deploy" starts by itself. When it has not, nothing is
published and the website stays as it is. When several changes arrive together, only the newest is published, with all of them in it. A change is finished
when the website has it, about three minutes after the merge: "Deploy" is green, and `/api/v1/health` there names its commit or a later one.

It builds the app, copies the database into `haostudy-backups`, tries the migrations with that copy, applies them, publishes the app, and opens it like a visitor: is it
the expected version, is it protected, does it refuse strangers? Last comes the public address of Render, which is looked at in the same way, and whether private pages can save there what is ticked in them. It says what it does and prints nothing private. All of it takes one to two minutes. The
last part of that is waiting: for some seconds, only a part of Cloudflare's computers has the new version. Single files can need up to a minute
longer. A page that stays empty in that minute works as soon as it is loaded again, because no browser remembers that a file was missing.

Every step starts only when the one before has worked. When one fails, the message says what is true now and how to go back. When only the last one fails, HaoStudy works, links to what is public may not, and nobody has to go back. Nothing goes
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
_Rollback_. This takes seconds, and the last 100 versions are there. Every migration leaves room for the version directly before it
([database.md](database.md)). Before you go back further, ask an agent whether that fits.

**Every version keeps the database that it was published with.** A version from before [a new database](#a-new-database) opens the old one: it shows the old data and nothing that was written since, and when
that database was deleted, it does not work at all. A release that fails says so when that is the case.

**What is public** ([decision 0027](decisions/0027-sharing.md)) is known to every version since January 2027. Concepts that are shared do not open with one from before, and everything works again when the newer one is back.

It does not end the connections of AIs. Versions from before 2026-12-28 refuse them and do not show them, and they work again when the newer one is back. Whoever goes
back because he does not trust an AI disconnects it first, in _Settings, AI access_.

Before that, every open tab has to say that everything is saved: when the newer version stores more, the earlier one cannot read what a tab had not saved yet, and
keeps it aside until the newer one is back. And the next merge publishes again what you went away from, so it has to be taken back on `main` as well before anything else is merged: your order to go back includes that. A migration and what is stored have to stay, or every
release is refused: [how](#taking-back-what-a-version-has-done).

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

### Taking back what a version has done

Nothing that was written since has to be lost: **take back what the program does, and keep what it stores.** This is possible because stored data only grows
([database.md](database.md#what-is-stored-only-grows)).

```bash
node tools/release/back-up.ts
git revert --no-commit <bad commit>
git checkout HEAD -- server/migrations server/records src/contract src/domain/entities src/domain/references.ts src/domain/transaction.ts
npm run typecheck      # names each other file that still needs the new property or kind of record: bring it back the same way
npm run check
```

- What was written into the new property stays stored, and is there again when the feature returns. Tabs that are still open save as usual.
- If one of these files also has the mistake itself, correct it by hand. Never remove a migration or lower a version: nothing could be published any more.
- If the migration itself has written something wrong, correct it with another migration. The history (`changes.before`) and the copy from before the release have the old values.

## A new database

For a version that cannot use the data from before, such as Tech and Life in January 2027. The password and the pages of [Render](decisions/0020-render.md) come along, whose links go on working, and his notes by a program that is used once. It is in `/root/haostudy-old/migrate` on his
computer and not here, because it sees real data. **Only when the user has said in this conversation that it is to be published.**

1. **Everything is saved, and then closed:** on each of his computers, every tab says that everything is saved, and then he closes it. No AI works with HaoStudy. What is written from now on would stay behind.
2. **Save what is there:** export his old notes once more, with `node /root/haostudy-old/export/run.mjs`. It stores a copy of the database as well, and says at the end whether anything is missing.
3. **Create the database,** in an empty folder outside of the project: `wrangler d1 create haostudy-2 --location apac`. It says the id. The old one keeps its name.
4. **Prepare it,** in the folder with exactly the version that is to be published: `node tools/release/new-database.ts <id>`. It creates the tables, takes over the password, the pages of Render
   and their entries in `files` from the database that the website uses, and compares them. It changes nothing there, and can be run again at any time. When it says that something is not the same:
   `wrangler d1 delete haostudy-2`, and back to step 3.
5. **Move his notes into it:** `node /root/haostudy-old/migrate/run.mjs website <id> --project <this folder>`. It gets a new copy of the old database, writes only what is different, gets a copy of the new one, and compares every value with a second program. It has to end with `MISSING OR WRONG: nothing`, and
   with a list of what has no place in the new version, for him. It can be run again at any time until the website uses the new database, and refuses afterwards.
6. **Tell GitHub the id:** `gh secret set HAOSTUDY_DATABASE_ID --env production --body <id>`. From here on, no earlier version can be published.
7. **Run steps 4 and 5 once more,** because something may have changed since. Step 5 says then that everything is there already. Then merge, and "Deploy" publishes it. It stops before it changes something when the id does not fit to the version, when the database is not prepared, and when a migration was
   changed after step 4.
8. **When "Deploy" is green,** enter the id in `~/.config/haostudy/website.env` as well. Not before, because `back-up.ts` and `password.ts` work with that one.
9. **Look at it with him:** he signs in with the same password, his notes are there, a link to a page of Render opens. AIs have to be connected again, and keys made again.
10. **Delete what is old only when he says so,** because that cannot be undone: `node /root/haostudy-old/delete-old.mjs --old <id> --new <id>` says how much it is, and its first lines how to go on. Never delete `haostudy-files` as a whole: the images of his notes and the pages of Render are in it.

All of it was tried in this order with Wrangler's databases on a computer and a copy of his notes, and not at Cloudflare yet.

**Until step 10 there is a way back,** to the old version with the old notes: [an earlier version](#going-back), and the old id in both places again. What was written in the new version is not in there, but stays in the new database. Before anything
else can be published then, the whole commit has to be reverted on `main`, also its migrations. So not as in [taking back what a version has done](#taking-back-what-a-version-has-done), which keeps them.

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
  writes no rows. Browsers notice it and load everything again. What was public at that moment is public again, also what he has stopped sharing since: look at it with him ("Shared" on a page, and the column in Render). The same is true for a stored copy.
- **A stored copy:** get it with `wrangler r2 object get haostudy-backups/before-release/<name>.sql.gz --remote`, unpack it, and put it into a new database with
  `wrangler d1 execute <name> --remote --file backup.sql`. `npm run tool -- integrity --from backup.sql` looks for damage before. Then the new id goes where [a new database](#a-new-database) says, in the steps 6 and 8,
  and a release follows. An import that a daily limit has stopped does not go on: `wrangler d1 info <database>` says how much each project has written
  today.
- **Which database is in use:** the one whose id is in `website.env`. `wrangler versions view <version> --name haostudy --json` shows that of each version.
- `wrangler d1 export` is no backup: it damages texts with a line break and the characters `\n`, which is common in code, and long ones cannot be read back.
- **The public address of Render** is the Worker `render`, with the same commands and `--name render`. It has no data. When a page cannot be shown, look at `haostudy` as well: that one answers, and its logs have the reason as `public_page_failed`.
- `wrangler tail haostudy --format json` shows every request with `outcome` and `cpuTime`. Each answer has the header `X-Request-Id`, and its entry in the logs the same
  as `requestId`.
- What was changed by SQL, no browser notices by itself ([database.md](database.md#changing-data-with-sql)).

All of this was done at Cloudflare on 2026-12-26 with invented content of 6 MB. Nobody has seen yet what an answer looks like when a daily limit is reached: the app expects status 429 or the number 1027. Do not cause it on purpose, because it stops the
user's other projects as well.

## A complete backup on your computer

Besides the one from the settings, an agent can make one that also has the history, the trash and the files: with a key of the app (_Settings,
AI access_) and `npm run tool -- backup --from https://<address>`, see [backup.md](backup.md). It restores the backup on trial and compares it with the
website. With invented content of 6 MB, this took half a minute.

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

| Free at Cloudflare                   | HaoStudy                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 100,000 requests to the server a day | A few when it opens, then one for each save, image or pause while searching, and one every 10 seconds while it is visible: 3,000 in 8 hours. One each time that somebody opens a page of Render. Somebody who reads a shared concept needs one, and one more for each drawing and picture on it; the program of the page costs none     |
| 100,000 rows written a day           | An ordinary change writes 3 to 17, with its history ([below](#rows-that-a-change-writes)): a long day of writing, about 5,000. Restoring invented content of 13,000 rows needs about 27,000                                                                                                                                             |
| 5 million rows read a day            | With the same content: 17,000 for a new browser, up to 8,000 for a search in texts, so 600 searches. An AI that reads every concept of it once: about 300,000. Somebody who reads a shared concept: about 10, 300 for a graph with 15 concepts and 45 lines, and 6,000 for one with 120 and 1,560 ([what that means](security.md#open)) |
| 500 MB for the database              | The same content needs 6 MB                                                                                                                                                                                                                                                                                                             |
| 10 GB for files and backups          | A backup of it needs 0.7 MB                                                                                                                                                                                                                                                                                                             |
| 10 ms of computing per request       | Usual requests need 3 ms there, a few up to 17, and none was stopped ([measured](testing.md#performance))                                                                                                                                                                                                                               |
| 64 MB for the server program         | 0.4 MB, started in 0.03 s of 1 s allowed                                                                                                                                                                                                                                                                                                |

### Rows that a change writes

Measured on 2027-01-01 with the local database, which counts as D1 does: indexes, the log of changes and the note for the AI activity are in it.

| In the app                                      | Rows | By a program or an AI                 | Rows  |
| ----------------------------------------------- | ---- | ------------------------------------- | ----- |
| The first pause while writing in a page         | 9    | A new concept with a page and a field | 17    |
| Each pause after that, for ten minutes          | 3    | A field, such as the priority         | 8     |
| The status or another field                     | 5    | A block of a page                     | 10–13 |
| A result of practice                            | 8    | A result of practice                  | 12    |
| A change in a drawing, then each one after that | 5, 3 | A topic, field, folder or table view  | 6–8   |
| The picture of a drawing, when he is done       | 10   | Deleting a concept with one result    | 15    |

The first search and the first list of uses after changes write a few more, because they prepare what has changed: about 2 for each page, and 1 for each link.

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
