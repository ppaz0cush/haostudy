# Status

_Last updated: 2026-12-26. Update this file at the end of every working session. Keep it short: replace what is no longer news, because
Git has the history. A test limits its length._

**Phase:** the backend is complete on the branch `feat/backend`, and waits for the user's acceptance. The user still works with the version
before, which keeps everything in the browser (branch `main`, port 5180).

**What the user wants** (2026-12-26): HaoStudy instead of Notion, on the way to a job at a large technology company. Alone, on his own
computer, not published anywhere, so security has no priority. It has to stay easy to change every week for five years, by agents who do not know
each other. His data comes before everything.

## What there is

Everything in `openspec/specs` works on a local server: knowledge, documents, drawings, boards, questions, practice, exploration,
settings, sign-in, several tabs and computers, and taking over the data from the browser. Texts, drawings and details have a version
history, and what is deleted goes to the trash. Ctrl+K finds what is written inside of texts and drawings, "@" links a text to a concept or question,
and "Mentioned in" shows where that was done. An empty text can start with a template, such as "Design problem". Programs and AI agents can use everything with a key ([api.md](api.md)). `npm start` keeps the
data in `~/.haostudy`, and tools look into it, back it up and bring it back ([maintenance.md](maintenance.md)). GitHub runs all checks and browser
scenarios after every push.

## Now

**In progress on 2026-12-26:** the whole project was reviewed in five areas, and everything is merged. New features for the user are on
branches `build-…`, each in a worktree of its own (`git worktree list`): long notes and pasting from Notion (`notes`), a safe start with updates
by a button (`everyday`), and practising a complete problem with a clock (`interview`, which takes data version 8 and migration 0004). They are
merged into `feat/backend` when they are finished. If this was interrupted: merge what is complete, and give up the rest.

**Next: the user tries it.** An instance with demo content is at http://localhost:5200, with its data in `~/haostudy-acceptance`. If it does not
run any more, start it in the folder of `feat/backend`: `npm start -- --data ~/haostudy-acceptance --port 5200`. Fix what the user finds first.

When the user has accepted:

1. The user downloads a backup in the version before: Settings, Data and backup. Nothing needs it, but it costs nothing.
2. Merge `feat/backend` into `main` and push. In the user's folder: stop the app, `npm ci`, `npm start`. The user opens port 5180 in the same
   browser as always, chooses a password, and takes over the data of the browser. Compare the numbers in Settings.
3. Publishing, if the user wants it: [deployment.md](deployment.md), "Setting it up once". It was never tried at the real Cloudflare; the skill
   `release` lists what only a real account can show.

What was built: [tasks](../openspec/changes/add-backend/tasks.md). Why it is built this way: [decision 0010](decisions/0010-server.md) and the
README of `src/data`. Four independent audits and two security reviews have looked at it. Their findings are fixed or in the
[backlog](BACKLOG.md), except for those in the first point below. The move from the version before was rehearsed with the real old app and demo
content: 73,334 values were equal, and nothing was lost. What goes wrong on the server is in `errors.log` in the folder with the data.

## Known limitations

- Four findings of the security review are open: [SECURITY-REVIEW.md](../SECURITY-REVIEW.md). The user has decided that security has no priority. Check
  or restore only backups that you have made yourself.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- AI assistants that use MCP only reach the app while it is open in a tab, and cannot change data. With a key, the API can do both.
- Texts above about 20 pages can take programs too long on Cloudflare's free plan ([api.md](api.md)), and saving one of 100 pages in the app may as
  well ([testing.md](testing.md#performance)). On the own computer there is no such limit.
- On the free plan, the published app can store about 33,000 records a day. Restoring a larger backup goes on the next day, when the same file is
  chosen again. A program should stay below 500 searches a day.
- Undo history ends when the app is closed. Ctrl+Z does not undo restoring an earlier text; the message and the history do.
- Files that nothing uses any more are only deleted by a command (`npm run tool -- clean-files`), and not in the published app.
- Automatic backups are prepared but not switched on, because the user has to allow the folder ([backup.md](backup.md#automatic-copies)).
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser, in the database of the version before the server. Never clear or use that
  origin for tests. The new version only reads that database, and never changes it.
- The code is at https://github.com/ppaz0cush/haostudy since 2026-12-25, when the user asked for it: `main` and `feat/backend`. The
  repository is public, so look for secrets and personal details in every new commit before pushing.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
- The clock of WSL may jump back by seconds when it disagrees with Windows. Never let times alone decide what is newer; tests of the
  app get a clock that only goes forward (`src/shared/testing/steady-clock.ts`), those of the server need a margin.
