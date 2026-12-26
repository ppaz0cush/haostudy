# Publishing the app

How HaoStudy gets to the internet, on Cloudflare's free plan, and how to go back. Cloudflare runs the app and its server, keeps the database (D1)
and the files (R2). GitHub checks every version. An agent publishes one from the computer of the user when the user says so.

**Where it is.** The address and the numbers of the account and the database are in `~/.config/haostudy/website.env` on the computer of the user, and
not here, because this repository is public. Wrangler, Cloudflare's tool, is signed in there for all projects of the user.

## Setting it up once

Done on 2026-12-26, except for the budget alert. For another account or computer:

### 1. Cloudflare

1. Create an account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) and switch on two-factor authentication in your
   profile. Whoever gets into this account has all your data.
2. **Workers & Pages:** next to _Your subdomain_, choose the name that your address will have: `https://haostudy.<name>.workers.dev`.
3. **R2 object storage:** go through the checkout. The storage is free up to a limit, but Cloudflare asks for a card and would charge
   for more (see [Costs and limits](#costs-and-limits)).
4. **Manage account, Billing, Billable usage:** choose _Create budget alert_, with 1 USD and your e-mail address. R2 has no limit for what it
   may cost, so this is the only thing that tells you. It is a message and stops nothing
   ([how it works](https://developers.cloudflare.com/billing/manage/budget-alerts/)).
5. The rest is for an agent: sign in with `npx wrangler login`, which opens the browser. Then, outside of the project, `wrangler d1 create haostudy
--location apac`, and `wrangler r2 bucket create` for `haostudy-files` and `haostudy-backups`. Never switch on public access. And the file
   `~/.config/haostudy/website.env`, only readable for the user:

   ```bash
   CLOUDFLARE_ACCOUNT_ID=<from "wrangler whoami">
   HAOSTUDY_DATABASE_ID=<from "wrangler d1 list">
   HAOSTUDY_URL=https://haostudy.<name>.workers.dev
   ```

### 2. The first release

`npm run release`, see [How a release works](#how-a-release-works). It creates the tables and publishes the app.

### 3. The first password

The published app never lets a password be chosen in the browser: whoever finds the address first could do that. In the folder of the project,
run `node tools/release/password.ts`. It asks for the password without showing it, and sets it. The same sets a new one when you have forgotten
it: all browsers have to sign in again, keys of programs stay valid, and no data changes. In the app, _Settings, Account_ changes it as well.

Where nobody is signed in to Cloudflare, the command prints three lines instead. Open _D1 SQL database, haostudy, Console_ there, paste and execute
them; if the console takes only one at a time, one after the other. Once a stored backup was restored, the app uses another database, for
example `haostudy-restored`. In the old one, the lines work as well, but change nothing for you. _Workers & Pages, haostudy, Bindings_ names the
one that the app uses.

### 4. Your data

In the app that you use now, open _Settings, Data_ and download a backup. In the published app, restore it: on the first page, or later in
the same place. What was in the published app before stays there under _Earlier data_. Compare the numbers of concepts and questions before you
write anything new. The app on your computer keeps its data, but the two do not know of each other: from now on, use only one.

### 5. Your own domain, if you want one

The domain has to be at Cloudflare. Open _Workers & Pages, haostudy, Settings, Domains & Routes_, add a custom domain, and switch on
_Always Use HTTPS_ for the domain. Then change `HAOSTUDY_URL` in the file above and publish again: the address at `workers.dev` stops
working, so that there is only one.

## How a release works

`npm run release` publishes the present commit. It refuses when something is not committed, or when GitHub has not checked this commit with success.
Then it builds the app, copies the database into `haostudy-backups`, applies the migrations, publishes the app, and opens it like a visitor: is it
the expected version, is it protected, does it refuse strangers? It says what it does and prints nothing private. All of it takes about a minute. The
last part of that is waiting: for some seconds, only a part of Cloudflare's computers has the new version.

Every step starts only when the one before has worked. When one fails, the message says what is true now and how to go back. Nothing goes
back by itself, because only you know whether something was written since.

Close the app in all browsers during a release. A copy of the database that is different from the database stops the release, and while
Cloudflare copies it, the app has to wait.

## Releases from GitHub

Not set up. It is another way to the same steps, for when nobody is signed in on a computer, and needed for a backup every night. It costs some
minutes at Cloudflare and GitHub, once.

### A token

**Manage account, Settings, Access management, Account API tokens:** create a token named `HaoStudy release`, from scratch, with the scope _Entire
Account_ and these permissions. It is shown only once. Let it end after a year, and then replace it in the same way.

| Permission         | Access | For                             |
| ------------------ | ------ | ------------------------------- |
| Workers Scripts    | Edit   | Publishing the app              |
| D1                 | Edit   | Migrations, and copies as well  |
| Workers R2 Storage | Edit   | Storing the backup of a release |
| Account Settings   | Read   | Finding the account             |

### GitHub

In the repository, open **Settings, Environments** and create `production`:

- _Required reviewers:_ yourself. Leave _Prevent self-review_ off, because nobody else could approve.
- _Allow administrators to bypass configured protection rules:_ off.
- _Deployment branches and tags:_ _Selected branches and tags_, and add the branch `main`. The release refuses _Protected branches only_,
  because that means every branch as long as none is protected.
- _Environment secrets_, also the two that are no real secrets, because GitHub then hides them in its logs:

  | Name                    | Value                                                             |
  | ----------------------- | ----------------------------------------------------------------- |
  | `CLOUDFLARE_API_TOKEN`  | The token                                                         |
  | `CLOUDFLARE_ACCOUNT_ID` | The account ID                                                    |
  | `HAOSTUDY_DATABASE_ID`  | The id of the database                                            |
  | `HAOSTUDY_URL`          | `https://haostudy.<name>.workers.dev`, with nothing after the end |

**When the repository is private,** GitHub offers environments and approvals only in paid plans, and it ignores those that were set up
while it was public. Enter the same four under _Settings, Secrets and variables, Actions_ as repository secrets, and tick _Publish
without asking again_ when you start a release. The release still only starts by hand.

### Publishing there

1. A push to GitHub starts **Check**: all tests, all scenarios in the browser, the production build, all migrations, known
   vulnerabilities. It publishes nothing.
2. To publish, open **Actions, Deploy, Run workflow**. Leave the commit empty for the latest version. GitHub refuses it when it is not on
   `main` or its checks have not passed.
3. GitHub asks you for the approval: _Review deployments_, `production`, _Approve and deploy_. If you do not want this release any more, choose
   _Reject_ there or cancel the run. As long as it waits, it holds up the next one.
4. It does the same as `npm run release`. The page of the run says what was done.

## Going back

These are two different things. Most problems only need the first.

**An earlier version of the app** leaves your data alone. At Cloudflare: _Workers & Pages, haostudy, Deployments_, choose the version,
_Rollback_. This takes seconds, and the last 100 versions are there. The earlier version then works with the present database. Every
migration leaves room for the version directly before it ([database.md](database.md)). Before you go back further, ask an agent whether
that fits, and never go back to a version from before a change of the database id: it would open the old database.

**An earlier state of the data** removes everything that was saved since. Only when data is damaged or gone, and first look at the _History_
of the document and at _Earlier data_ in the settings. Download a backup of the present state before.

| What there is                | How far back                    | What it brings back                          |
| ---------------------------- | ------------------------------- | -------------------------------------------- |
| Time Travel at Cloudflare    | Every minute of the last 7 days | The database, in its place. It can be undone |
| `before-release/` in storage | Every release, for good         | The database, as a new one next to the old\* |
| `scheduled/` in storage      | Every night, when switched on   | The same                                     |
| Backups from the settings    | When you made one               | Everything including images, on any computer |

\* What it writes counts for the [daily limit](#costs-and-limits), about two rows for each one in the copy: 32,675 rows wrote 66,841. More than
45,000 rows do not fit into a day on the free plan. The page of the release names their number.

The first three are commands, so [an agent has to do it](#working-on-it-by-command). They contain no images: those stay in `haostudy-files`,
where a file is never changed. All of them are in the same Cloudflare account. **Only the backups that you download survive the loss of
that account.**

## Working on it by command

**What has to be true:** the user has asked for it in this conversation, and knows what will be missing afterwards. There is a copy of the present state.
No key, no password and nothing that he has written appears in an output. Copies that were made for looking are deleted, and an old database stays until he
says otherwise.

**What cannot be guessed:**

- Only `npm run release` publishes. `wrangler deploy` would leave out the backup and the checks. `node tools/release/smoke-test.ts https://<address>` checks any
  address, and `node tools/release/back-up.ts` stores a copy at any time.
- Wrangler is signed in on the user's computer for all of his projects, so never sign it out. Run it in an empty folder outside of the project and with
  `--name haostudy`: inside, it reads `wrangler.jsonc`, whose database id leads nowhere on purpose. Without a terminal, it answers its own questions with yes.
- **An earlier version:** `wrangler rollback <version> --name haostudy`. The release has named it, and `wrangler deployments list` names all. For 16 seconds
  afterwards, old and new computers answer in turns.
- **An earlier moment:** `wrangler d1 time-travel info <database> --timestamp <in UTC>` names the bookmark, and `restore --bookmark` prints the one that undoes it. It
  writes no rows. Browsers notice it and load everything again.
- **A stored copy:** get it with `wrangler r2 object get haostudy-backups/before-release/<name>.sql.gz --remote`, unpack it, and put it into a new database with
  `wrangler d1 execute <name> --remote --file backup.sql`. `npm run tool -- integrity --from backup.sql` looks for damage before. Then the new id goes into
  `website.env`, and a release follows. An import that a daily limit has stopped does not go on: `wrangler d1 info <database>` says how much each project has written
  today.
- **Which database is in use:** `haostudy`, until a stored copy was restored. `wrangler versions view <version> --name haostudy --json` shows its id.
- `wrangler d1 export` is no backup: it damages texts with a line break and the characters `\n`, which is common in code, and long ones cannot be read back.
- `wrangler tail haostudy --format json` shows every request with `outcome` and `cpuTime`. Each answer has the header `X-Request-Id`, and its entry in the logs the same
  as `requestId`.
- What was changed by SQL, no browser notices by itself ([database.md](database.md#changing-data-with-sql)).

All of this was done at Cloudflare on 2026-12-26 with the complete demo content: a migration on existing data, the copy and its comparison, going back to the
version before that migration and forward again, a stored copy as a new database, and the complete backup below; and going back to an earlier moment with a
small database (its first minute is refused with "internal error"). Nobody has seen yet what an answer looks like
when a daily limit is reached. The app expects status 429 or the number 1027. Do not cause it on purpose, because it stops the user's other projects as well.

## A complete backup on your computer

Besides the one from the settings, an agent can make one that also has the history, the trash and the files: with a key of the app (_Settings,
Account_) and `npm run tool -- backup --from https://<address>`, see [backup.md](backup.md). It restores the backup on trial and compares it with the
website. For the demo content, this took half a minute.

## Backup every night

Prepared, but off. It copies the database into `haostudy-backups`, compares the copy with the database, and puts nothing into GitHub, where
everybody could download it from a public repository. To switch it on:

1. At Cloudflare, create a second token `HaoStudy backup` in the same place and with the same scope as the first, but only with the permissions D1
   _Edit_ and Workers R2 Storage _Edit_. It cannot publish.
   Cloudflare has no smaller permission for copying a database.
2. At GitHub, create the environment `backup`, without a reviewer, only for the branch `main`, with the secrets `CLOUDFLARE_API_TOKEN` (the new
   one), `CLOUDFLARE_ACCOUNT_ID` and `HAOSTUDY_DATABASE_ID`. In a private repository, the backup uses the repository secrets
   from above, and needs no second token.
3. Start it once by hand: _Actions, Backup, Run workflow_.
4. Under _Settings, Secrets and variables, Actions, Variables_, create the repository variable `NIGHTLY_BACKUP` with the value `on`.
5. Copies stay until you delete them. To have that done after 90 days, open the bucket `haostudy-backups` at Cloudflare, _Settings, Object
   Lifecycle Rules, Add rule_: only for the prefix `scheduled/`, delete after 90 days.
6. Look at _Actions, Backup_ the next morning. The job of the night has to be green. Grey means that it was skipped and nothing was copied:
   then the variable of step 4 is missing or has another value.

GitHub stops schedules in public repositories after 60 days without a change, and tells you by e-mail.

## When a migration fails

The new version was not published, and the app keeps running as before. Your data is as it was, so there is nothing to go back to. The page
of the run says which of these two it was:

- **"All migrations were applied, only the answer got lost."** The connection broke at the last moment. Start the release again.
- **It names a file that failed.** Nothing of that one was applied. If several were waiting, the ones before it stay.

For the second, let an agent find the cause with a copy of the real data: the file of the backup from this release, which the page of the run names. Migrations that
only fail with real data are the reason why the backup comes first. How to correct it: [database.md](database.md).

## Investigating problems

- **The app does not open:** `https://<address>/api/v1/health` says which version runs and whether the database answers.
- **Something fails in the app:** _Workers & Pages, haostudy, Observability_ has the errors of the last seven days. They contain no text of
  yours, and Cloudflare keeps no list of the addresses that were asked for. Note the time and what you did, so that an agent finds the entry.
- **Something fails, and there is no entry:** the server was stopped because it needed more computing time than the free plan allows. That
  is only counted, under _Workers & Pages, haostudy, Metrics, Errors by outcome_.
- **Error 1027, or nothing can be saved until the next morning:** a daily limit was reached, see [Costs and limits](#costs-and-limits).
- **A release failed:** the page of the run in GitHub.
- **A strange sign-in:** _Settings, Account_ lists all browsers and signs them out. Or set a new password as above. Keys of programs stay
  valid then, so also take back every key there that you do not know.
- **"Too many wrong passwords" although you have tried none:** somebody else tries them. Browsers in which you have signed in before are
  not affected. In a new one, wait for as long as the message says. Setting a new password as above lets everybody try again at once.

## Costs and limits

Nothing, as long as you stay below these. Only R2, the storage for files and backups, can cost anything at all: for more than 10 GB, and for
more than 1 million writes or 10 million reads of files a month, where those that fail count as well. The app therefore refuses new files at 9 GB,
also when many arrive at once. The rest is for the backups, which it does not count: look at them when files come close to that. The number of
reads and writes is far from what one person needs, and nothing limits it, so the budget alert is there for both.

The daily limits and the storage count for all projects of the account together. At a daily limit the app stops until 00:00 UTC. Restoring a backup that needs more than a day goes on when you restore the same file again the
next day; your present data stays in use until it is complete. A full database saves nothing new until something is deleted.

| Free at Cloudflare                   | HaoStudy                                                                                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| 100,000 requests to the server a day | A few when it opens, then one for each save, image or pause while searching                               |
| 100,000 rows written a day           | Restoring the demo content, 13,000 rows, needs about 27,000                                               |
| 5 million rows read a day            | Demo content: 17,000 for a new browser, up to 8,000 for a search in texts, so 600 searches                |
| 500 MB for the database              | The complete demo content needs 6 MB                                                                      |
| 10 GB for files and backups          | A backup of the demo content needs 0.7 MB                                                                 |
| 10 ms of computing per request       | Usual requests need 3 ms there, a few up to 17, and none was stopped ([measured](testing.md#performance)) |
| 64 MB for the server program         | 0.4 MB, started in 0.03 s of 1 s allowed                                                                  |

GitHub is free for public repositories. A private one has 2,000 minutes a month, by our estimate enough for 50 pushes.

## What protects the app

- **One door.** The app has exactly one address. Versions get no preview addresses, because each would lead to the same data. A search engine
  finds nothing, and no other website can show the app inside of its own page.
- **Only its own code.** The browser runs no code except for the files of the app (`Content-Security-Policy` in `public/_headers`). Text that was pasted cannot
  smuggle any in. The scenarios fail as soon as the browser reports a violation.
- **No contact to others,** except for images, videos and audio that you have linked.
- **No accident.** The configuration in the repository leads to no real database, so a deployment past the release fails. A build for a local
  server, where the first visitor chooses the password, is refused.
- **No loud logs.** The logs of a public repository are public. They name the number of rows in a backup, but no content, no address and no key.

The policy has three exceptions, because the app does not work without them:

| Exception                                    | Reason                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Styles inside of the page                    | The editor, the drawings and the graph create them while they run                                                    |
| Images, media and requests to other websites | Linked images are shown, and pasted ones are fetched in order to keep them                                           |
| `unsafe-eval` for one worker                 | It makes fonts smaller for drawings. Only its own file may do that, and it sees fonts and characters, not your texts |

`index.html` contains one small script, which sets the theme before anything is visible. The policy has its hash. After a change, a
test names the new one.
