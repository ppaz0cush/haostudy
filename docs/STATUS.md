# Status

_Last updated: 2026-12-25. Update this file at the end of every working session. Keep it short: replace what is no longer news, because
Git has the history. A test limits its length._

**Phase:** the backend is being built on the branch `feat/backend`. The app runs on it completely. The user still works with the version
before, which keeps everything in the browser (branch `main`, port 5180).

## What there is

Everything in `openspec/specs` works on a local server: knowledge, documents, drawings, boards, questions, practice, exploration,
settings, sign-in, several tabs and computers, and taking over the data from the browser. All checks, 150 browser scenarios and all
performance targets pass (see [testing.md](testing.md)).

## Now

The plan and what is done: [tasks](../openspec/changes/add-backend/tasks.md). Why it is built this way:
[decision 0010](decisions/0010-server.md) and the README of `src/data`.

## Known limitations

- Search covers titles and descriptions, not the text of documents and drawings. The plain text is stored already.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- AI assistants that use MCP only reach the app while it is open in a tab, and cannot change data.
- Undo history ends when the app is closed.
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser, in the database of the version before the server. Never clear or use that
  origin for tests. The new version only reads that database, and never changes it.
- The data version is 6.
- The code is at https://github.com/ppaz0cush/haostudy since 2026-12-25, when the user asked for it: `main` and `feat/backend`. The
  repository is public, so look for secrets and personal details in every new commit before pushing.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
- The clock of WSL may jump back by seconds when it disagrees with Windows. Never let times alone decide what is newer; unit tests get a
  clock that only goes forward (`src/shared/testing/steady-clock.ts`).
