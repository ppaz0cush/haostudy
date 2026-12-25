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
7. **Dependencies.** `npm outdated` and `npm audit`. Update one library at a time, read its changelog, run all tests, and look at the screens it
   affects. React Flow, BlockNote and Base UI affect the most. Babel stays at 7 for now (decision 0002).
8. **Backlog.** Remove what is done or no longer wanted.

Refactor in separate commits that change no behavior. Leave stable code alone unless a planned change needs it to be different.
