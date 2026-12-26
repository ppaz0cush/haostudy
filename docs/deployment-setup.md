# Setting up the website

What has to be done once for another account or computer, and two things that are prepared and not switched on. The website of the user is set up since
2026-12-26, except for the budget alert. How it is used, and how to go back: [deployment.md](deployment.md).

## At Cloudflare

1. Create an account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) and switch on two-factor authentication in your
   profile. Whoever gets into this account has all your data.
2. **Workers & Pages:** next to _Your subdomain_, choose the name that your address will have: `https://haostudy.<name>.workers.dev`.
3. **R2 object storage:** go through the checkout. The storage is free up to a limit, but Cloudflare asks for a card and would charge
   for more (see [Costs and limits](deployment.md#costs-and-limits)).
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

## The first release

`npm run release`, see [How a release works](deployment.md#how-a-release-works). It creates the tables and publishes the app.

Then [the first password](deployment.md#the-first-password) and [your data](deployment.md#your-data).

## Your own domain, if you want one

The domain has to be at Cloudflare. Open _Workers & Pages, haostudy, Settings, Domains & Routes_, add a custom domain, and switch on
_Always Use HTTPS_ for the domain. Then change `HAOSTUDY_URL` in the file above and publish again: the address at `workers.dev` stops
working, so that there is only one.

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
