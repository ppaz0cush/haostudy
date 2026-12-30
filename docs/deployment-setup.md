# Setting up the website

What has to be done once for another account or computer. The website of the user is set up since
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

`npm run release` on the computer, see [How a release works](deployment.md#how-a-release-works). It creates the tables and publishes the app.

Then [the first password](deployment.md#the-first-password) and [your data](deployment.md#your-data).

## Your own domain, if you want one

The domain has to be at Cloudflare. Open _Workers & Pages, haostudy, Settings, Domains & Routes_, add a custom domain, and switch on
_Always Use HTTPS_ for the domain. The app opens at both addresses then. Leave `HAOSTUDY_URL` as it is: a release takes only the one at `workers.dev`, because the links of
[Render](decisions/0019-render.md) are beside it and have to work for good. A domain ends when it is not renewed, and then somebody else can buy it and imitate the page on which you sign in. So stop using it before.

## Publishing from GitHub

Set up since 2026-12-29: whatever comes to `main` is published when its checks have passed ([how](deployment.md#how-a-release-works)). It needs three things.

### A token

**Manage account, Settings, Access management, Account API tokens** at Cloudflare: create a token named `HaoStudy release`, from scratch, with the scope _Entire
Account_ and these permissions. It is shown only once. Let it end after a year, and then replace it in the same way.

| Permission         | Access | For                             |
| ------------------ | ------ | ------------------------------- |
| Workers Scripts    | Edit   | Publishing the app and Render   |
| D1                 | Edit   | Migrations, and copies as well  |
| Workers R2 Storage | Edit   | Storing the backup of a release |
| Account Settings   | Read   | Finding the account             |

It belongs into the secret `CLOUDFLARE_API_TOKEN` below, and nowhere else.

### The environment `production`

In the repository at GitHub, under **Settings, Environments**:

- _Deployment branches and tags:_ _Selected branches and tags_, with the branch `main`. The release refuses _Protected branches only_, because that means
  every branch as long as none is protected in the old way.
- _Required reviewers:_ none, or GitHub waits for an approval each time.
- _Environment secrets_, also the three that are no real secrets, because GitHub then hides them in its logs:

  | Name                    | Value                                                             |
  | ----------------------- | ----------------------------------------------------------------- |
  | `CLOUDFLARE_API_TOKEN`  | The token                                                         |
  | `CLOUDFLARE_ACCOUNT_ID` | The account ID                                                    |
  | `HAOSTUDY_DATABASE_ID`  | The id of the database                                            |
  | `HAOSTUDY_URL`          | `https://haostudy.<name>.workers.dev`, with nothing after the end |

When the database or the address changes, `website.env` and these secrets have to change together.

**When the repository is private,** GitHub offers environments and rules only in paid plans. Enter the same four under _Settings, Secrets and variables,
Actions_ as repository secrets.

### The rule for `main`

Under **Settings, Rules, Rulesets**, the rule `main has passed` holds for the branch `main` and for everybody:

- _Require status checks to pass:_ `Everything has passed`, from GitHub Actions, with _Require branches to be up to date before merging_. So exactly what was checked
  comes to `main`, and "Check" there only has to take over the result.
- _Block force pushes_ and _Restrict deletions_, because the website would follow `main` back to an earlier version.

GitHub says "out of date" when `main` has gone on: bring it into the branch, push, and wait for its check.

Under **Settings, General, Pull Requests**, only _Allow squash merging_ is switched on, with _Pull request title and description_: so every change is one commit that says what is different and can be taken back.
_Automatically delete head branches_ is on as well. What was in a branch stays in its pull request.
