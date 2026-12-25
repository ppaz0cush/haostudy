# Status

_Last updated: 2026-12-25. Update this file at the end of every working session. Keep it short: replace what is no longer news, because
Git has the history. A test limits its length._

**Phase:** the backend is being built on the branch `feat/backend`. The app runs on it completely. The user still works with the version
before, which keeps everything in the browser (branch `main`, port 5180).

## What there is

Everything in `openspec/specs` works on a local server: knowledge, documents, drawings, boards, questions, practice, exploration,
settings, sign-in, several tabs and computers, and taking over the data from the browser. Texts, drawings and details have a version
history, and what is deleted goes to the trash. Programs and AI agents can use everything with a key ([api.md](api.md)). `npm start` keeps the
data in `~/.haostudy`, and tools look into it, back it up and bring it back ([maintenance.md](maintenance.md)). GitHub runs all checks and browser
scenarios after every push.

## Now

The plan and what is done: [tasks](../openspec/changes/add-backend/tasks.md). Why it is built this way:
[decision 0010](decisions/0010-server.md) and the README of `src/data`. Publishing is prepared but was never tried at the real
Cloudflare; the next step for that is the user's ([deployment.md](deployment.md), "Setting it up once").

## Known limitations

- Six findings of the security review are open, one of them high: [SECURITY-REVIEW.md](../SECURITY-REVIEW.md). Until then, check or restore only backups
  that you have made yourself. The user has decided on 2026-12-25 to have them written down first, not fixed.
- Search in the app covers titles and descriptions, not the text of documents and drawings. The API for programs has a full-text search.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- AI assistants that use MCP only reach the app while it is open in a tab, and cannot change data. With a key, the API can do both.
- Texts above about 20 pages can take programs too long on Cloudflare's free plan ([api.md](api.md)), and saving one of 100 pages in the app may as
  well ([testing.md](testing.md#performance)). On the own computer there is no such limit.
- Undo history ends when the app is closed. Ctrl+Z does not undo restoring an earlier text; the message and the history do.
- Files that nothing uses any more are only deleted by a command (`npm run tool -- clean-files`), and not in the published app.
- Automatic backups are prepared but not switched on, because the user has to allow the folder ([backup.md](backup.md#automatic-copies)).
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser, in the database of the version before the server. Never clear or use that
  origin for tests. The new version only reads that database, and never changes it.
- The data version is 6.
- The code is at https://github.com/ppaz0cush/haostudy since 2026-12-25, when the user asked for it: `main` and `feat/backend`. The
  repository is public, so look for secrets and personal details in every new commit before pushing.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
- The clock of WSL may jump back by seconds when it disagrees with Windows. Never let times alone decide what is newer; tests of the
  app get a clock that only goes forward (`src/shared/testing/steady-clock.ts`), those of the server need a margin.
