---
name: review-changes
description: Review a change to HaoStudy as somebody who has not written it, before it is merged or released. Use for larger changes, for the work of another agent, and when asked for a review or an audit.
---

# Review changes

The user does not read code, so nobody else will find the mistake. Use a fresh context: a separate agent, or at least a new session.

1. **What should be different for the user?** Commit messages, and the changes in `openspec/specs`. Then
   `git diff --stat <target>...<branch>`, where the target is the branch that the change goes into. [STATUS](../../../docs/STATUS.md) names it.
2. **Begin where a mistake is expensive:**
   - _Data:_ `src/data`, `src/contract`, `server/records`, `server/workspaces`, `server/history`, `server/migrations`, `tools/backup`
   - _Access and costs:_ `server/auth`, `server/files`, everything that a key or a stranger can call
   - then what the user sees
3. **Try to break it instead of reading along.** Ask of each change:
   - Two tabs, two computers, no connection, a crash in the middle, an answer that gets lost, the same request twice, a clock that is set back
   - Undo afterwards. The trash and the history afterwards. A backup from before the change, and one from after it
   - Vietnamese text, emojis, code with `\n`, very long, empty, `null` instead of missing
   - Does the way of saving change? Then let chance try it, too: `HISTORIES=500 npx vitest run src/data/simulation` ([testing](../../../docs/testing.md))
   - How many rows does it read and write, and how many requests does it take, with the data of years?
4. **Is it proven?** Take the fix away for a moment: does its test fail? A test that passes either way proves nothing.
5. **Confirm every finding** with a test or in the browser before you report it. Name what happens to the user, how to reproduce it, the place, and
   what to do. Leave out matters of taste.
6. **Fix what is confirmed,** the failing test first. Then `npm run check`, the scenarios concerned, and `verify-app`. What is not worth fixing now goes to
   `docs/BACKLOG.md` with the reason.
