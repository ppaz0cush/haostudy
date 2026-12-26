---
name: continue-work
description: Take over work on HaoStudy that another session has left, or leave your own so that somebody else can go on. Use at the start when something is unfinished or no task is clear, and before a session ends without being done.
---

# Continue work

Nobody can ask the session before. What is not in the repository is lost.

## Taking over

1. **What is going on?** "Now" in `docs/STATUS.md`. A larger change has a folder in `openspec/changes` with its plan and a `tasks.md`.
2. **What is really there?** `git status`, `git log --oneline -15`, `git worktree list`, `git branch -a --no-merged origin/main`. Uncommitted changes belong to
   somebody: read `git diff`, and never discard or overwrite them without knowing what they are.
   After a crash of the computer, `git fsck` names a commit that was only half written: set its branch back to the one before
   (`git reflog`). The files are still there.
3. **Does it work?** `npm ci` when `package-lock.json` has changed, then `npm run check`. If it fails, find out first whether the last commit or an
   uncommitted change is the reason.
4. **Trust, but look.** For a task that is ticked, there should be a test or a scenario. Run the one that you build on.
5. Go on with the next open point. If the plan turns out to be wrong, correct the plan in the same commit.

Without anything unfinished: "Next" in `docs/BACKLOG.md`, and otherwise ask the user what matters most.

## Handing over

1. Commit everything that works, in steps that make sense on their own. If the checks refuse the rest, leave it uncommitted and say so. Commit
   early while you work, and keep no notes in `/tmp`: this computer has stopped without a warning before, and that folder was empty afterwards.
2. In `docs/STATUS.md`, "Now": what works and how you have verified it, what is open, the next step, what is risky, and the files that matter. Replace
   what is no longer true. Tick a task only when it is verified.
3. Decisions that somebody would question go to `docs/decisions`, and things you have noticed on the way to `docs/BACKLOG.md`.
4. Stop your servers, delete temporary files and worktrees that are merged.
5. Read what you have written as if you knew nothing else. Could you go on?
