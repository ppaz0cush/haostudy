---
name: maintain-repo
description: Periodic health check of the HaoStudy repository - technical debt, duplicates, unused code, outdated documentation and dependencies. Use when asked for maintenance, or after about ten feature changes.
---

# Maintain the repository

The goal is that the next change is as cheap as the last one. Fix what is worth it now, and write the rest down.

1. **Baseline.** `npm run check && npm run test:e2e && npm run test:perf`. Compare the numbers with `docs/testing.md`.
2. **Unused code.** `npm run unused` finds exports and files. Also look for options nobody passes and branches that cannot happen.
3. **Duplicates.** Compare features that do similar things (`knowledge` and `questions`, `boards` and `exploration`). Extract only what must stay
   the same.
4. **Growing files.** `find src -name '*.ts*' | xargs wc -l | sort -n | tail -15`. Split by responsibility, not by length.
5. **Coupling.** `npm run boundaries:map`. Can a dependency between features become a link?
6. **Documentation.** Follow `AGENTS.md` as if you were new. Do the READMEs name existing files? Do the specs match the app, and does `npm run specs` accept them? Shorten.
7. **Libraries.** Every few months, as [below](#updating-the-libraries).
8. **Backlog.** Remove what is done or no longer wanted.

Refactor in separate commits that change no behavior. Leave stable code alone unless a planned change needs it to be different.

## Updating the libraries

Rehearsed on 2026-12-26 with 17 outdated libraries: 15 needed nothing but the new number. Small steps every few months stay that easy. `.npmrc` leaves
out versions that are less than three days old.

1. **Begin clean,** in a branch or worktree of your own, with everything committed and `npm run check` passing.
2. **See what there is:** `npm outdated` and `npm audit`. [docs/libraries.md](../../../docs/libraries.md) names those that are held back on purpose, and what each
   library is for.
3. **All small steps at once** (the first number stays, or the second below 1.0): `npm install <name>@latest <name>@latest …`, with `-D` for development.
   Keep together what belongs together: the three of `@blocknote`, the four of `@shikijs`, and `wrangler` with `@cloudflare/*`. Then
   `npm run check`, and commit.
4. **Each large step alone,** in a commit of its own. Read its changelog between the two versions first. `npm run typecheck` takes a second and
   shows most of what has changed. When it needs more than an hour, take it back, and write into `docs/libraries.md` why it waits.
5. **Test what users see:** `npm run test:e2e`, and `npx vitest run --project tools`. The second creates and finds databases, so it fails when a new
   Wrangler keeps them in another place. Never adapt the path in `tools/data/folder.ts` to make it pass: the user's data is at the old one.
6. **Look** at what has changed (`verify-app`): BlockNote at a text with all kinds of blocks, React Flow at a board, Excalidraw at a drawing and its picture,
   Base UI at menus and dialogs. `npm run test:perf` after BlockNote, React or React Flow.

`git revert` and `npm ci` go back, as long as the user has not written with the new version. After that, an older BlockNote or Excalidraw may not know what
the newer one has stored: then correct forward.

**A newer Node:** version 24 gets corrections until about April 2028. Change `.nvmrc`, `engines` and `devEngines` in `package.json`, `@types/node` and
README.md together; `tests/build/node-version.test.ts` names what was forgotten. The user has to install it, so tell him how.
