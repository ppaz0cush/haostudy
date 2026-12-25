# Publishing the app

How HaoStudy gets to the internet, on Cloudflare's free plan, and how to go back. Nothing here is switched on until the accounts exist.
Cloudflare runs the app and its server, keeps the database (D1) and the files (R2). GitHub checks every version and publishes one when
you say so. Agents follow `.agents/skills/release`, which also has the commands.

## Setting it up once

The code has to be on GitHub already; an agent pushes it when you ask. Everything else happens in the browser, except for the
password. The names have to be exactly as written.

### 1. Cloudflare

1. Create an account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) and switch on two-factor authentication in your
   profile. Whoever gets into this account has all your data.
2. **Workers & Pages:** next to _Your subdomain_, choose the name that your address will have: `https://haostudy.<name>.workers.dev`. Copy
   the _Account ID_ on the same page.
3. **D1 SQL database:** create a database `haostudy`. Its page shows its id.
4. **R2 object storage:** go through the checkout. The storage is free up to a limit, but Cloudflare may ask for a card and would charge
   for more (see [Costs and limits](#costs-and-limits)). Create two buckets: `haostudy-files` for your images and `haostudy-backups`.
   Leave public access off for both.
5. **Manage account, Account API tokens:** create a token named `HaoStudy release`, from scratch, with an account policy and these
   permissions. It is shown only once. Let it end after a year, and then replace it in the same way.

   | Permission         | Access | For                             |
   | ------------------ | ------ | ------------------------------- |
   | Workers Scripts    | Edit   | Publishing the app              |
   | D1                 | Edit   | Migrations, and copies as well  |
   | Workers R2 Storage | Edit   | Storing the backup of a release |
   | Account Settings   | Read   | Finding the account             |

### 2. GitHub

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

### 3. The first release

Start it as described in [How a release works](#how-a-release-works). It creates the tables and publishes the app.

### 4. The first password

The published app never lets a password be chosen in the browser: whoever finds the address first could do that. In the project
folder on your computer, run `node tools/release/password.ts`. It asks for the password without showing it, and prints two lines.
At Cloudflare, open _D1 SQL database, haostudy, Console_, paste all three and execute them. If the console takes only one at a time, do
it one after the other. Now sign in to the app.

The same sets a new password when you have forgotten it. All browsers have to sign in again, keys of programs stay valid, and no data
changes.

### 5. Your data

In the app that you use now, open _Settings, Data_ and download a backup. In the published app, restore it in the same place.
What was in the published app before stays there under _Earlier data_. Compare the numbers of concepts and questions before you
write anything new. The app on your computer keeps its data, but the two do not know of each other: from now on, use only one.

### 6. Your own domain, if you want one

The domain has to be at Cloudflare. Open _Workers & Pages, haostudy, Settings, Domains & Routes_, add a custom domain, and switch on
_Always Use HTTPS_ for the domain. Then change the secret `HAOSTUDY_URL` and publish again: the address at `workers.dev` stops working,
so that there is only one.

## How a release works

1. A push to GitHub starts **Check**: all tests, all scenarios in the browser, the production build, all migrations, known
   vulnerabilities. It publishes nothing.
2. To publish, open **Actions, Deploy, Run workflow**. Leave the commit empty for the latest version. GitHub refuses it when it is not on
   `main` or its checks have not passed.
3. GitHub asks you for the approval: _Review deployments_, `production`, _Approve and deploy_.
4. It looks whether everything is set up, copies the database, applies the migrations, publishes the app, and then opens it like a visitor: is
   it the expected version, is it protected, does it refuse strangers? The page of the run says what was done.

Every step starts only when the one before has worked. When one fails, the page of the run says what is true now and how to go back.
Nothing goes back by itself, because only you know whether something was written since.

Close the app in all browsers during a release. A copy of the database that is different from the database stops the release, and while
Cloudflare copies it, the app has to wait.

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
| `before-release/` in storage | Every release, for good         | The database, as a new one next to the old   |
| `scheduled/` in storage      | Every night, when switched on   | The same                                     |
| Backups from the settings    | When you made one               | Everything including images, on any computer |

The first three are commands, so ask an agent to follow `.agents/skills/release`. They contain no images: those stay in `haostudy-files`,
where a file is never changed. All of them are in the same Cloudflare account. **Only the backups that you download survive the loss of
that account.**

## Backup every night

Prepared, but off. It copies the database into `haostudy-backups`, compares the copy with the database, and puts nothing into GitHub, where
everybody could download it from a public repository. To switch it on:

1. At Cloudflare, create a second token `HaoStudy backup` with the permissions D1 _Edit_ and Workers R2 Storage _Edit_. It cannot publish.
   Cloudflare has no smaller permission for copying a database.
2. At GitHub, create the environment `backup`, without a reviewer, only for the branch `main`, with the secrets `CLOUDFLARE_API_TOKEN` (the new
   one), `CLOUDFLARE_ACCOUNT_ID` and `HAOSTUDY_DATABASE_ID`. In a private repository, the backup uses the repository secrets
   from above, and needs no second token.
3. Start it once by hand: _Actions, Backup, Run workflow_.
4. Under _Settings, Secrets and variables, Actions, Variables_, create the repository variable `NIGHTLY_BACKUP` with the value `on`.

Copies stay until you delete them. To have that done after 90 days, add a lifecycle rule for objects that begin with `scheduled/` in the
settings of the bucket. GitHub stops schedules in public repositories after 60 days without a change, and tells you by e-mail.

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
- **Error 1027, or nothing can be saved until the next morning:** a daily limit was reached, see [Costs and limits](#costs-and-limits).
- **A release failed:** the page of the run in GitHub.
- **A strange sign-in:** _Settings, Account_ lists all browsers and signs them out. Or set a new password as above. Keys of programs stay
  valid then, so also take back every key there that you do not know.
- **"Too many wrong passwords" although you have tried none:** somebody else tries them. Browsers in which you have signed in before are
  not affected. In a new one, wait for as long as the message says. Setting a new password as above lets everybody try again at once.

## Costs and limits

Nothing, as long as you stay below these. Only the storage for files can cost anything at all, because Cloudflare charges for what is
above its limit. The app therefore refuses new files at 9 GB, also when many arrive at once. The rest is for the backups, which
it does not count: look at them when files come close to that. At a daily limit the app stops until 00:00 UTC. Restoring a backup that needs more than a day goes on when you
restore the same file again the next day; your present data stays in use until it is complete. A full database saves nothing new until something is deleted.

| Free at Cloudflare                   | HaoStudy                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| 100,000 requests to the server a day | A few when it opens, then one for each save or image                          |
| 100,000 rows written a day           | Restoring the demo content, 13,000 rows, needs about 27,000                   |
| 5 million rows read a day            | Demo content: 17,000 for a new browser, up to 8,000 for a search of a program |
| 500 MB for the database              | The complete demo content needs 6 MB                                          |
| 10 GB for files and backups          | A backup of the demo content needs 0.7 MB                                     |
| 10 ms of computing per request       | Measured with every request (`server/README.md`)                              |
| 64 MB for the server program         | 0.4 MB, started in 0.03 s of 1 s allowed                                      |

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
