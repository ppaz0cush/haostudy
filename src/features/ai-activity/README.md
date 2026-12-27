# ai-activity

What AIs and programs have changed for the user, and the way back.

| Looking for                                         | File                                           |
| --------------------------------------------------- | ---------------------------------------------- |
| The page `/ai-activity`, also for one AI or concept | `AiActivityPage.tsx`                           |
| The page of one job, `/ai-activity/:id`             | `AiJobPage.tsx`                                |
| One job, with its buttons                           | `JobEntry.tsx`                                 |
| What it has done to each thing, and what has stayed | `ChangeList.tsx`, `ChangeRow.tsx`, `fields.ts` |
| What is different in a text                         | `TextChange.tsx`, `text-difference.ts`         |
| Undoing and bringing back, with what is said after  | `job-actions.ts`, `outcome.ts`                 |
| Icons and names of the kinds of things              | `kinds.ts`                                     |

## Rules

- Nothing here decides what comes back and what stays. The server does (`server/activity`), and the page only says it in plain words. The rules
  are in [docs/domain.md](../../../docs/domain.md), "What an AI has done".
- **Never say "you" about a change.** The server names another job when it is certain that all of it comes from there. Otherwise nobody knows
  whether it was the user (`causeOf`).
- Undoing asks nothing before. The tab saves what he has typed first and asks for the changes afterwards (`src/data/ai-activity.ts`), so an open
  text or board shows the result at once, and his own words are among those that stay.
- A large job is undone by several requests, one after the other. It goes on when he leaves the page. When it stops in the middle, everything fits
  together, and "Undo the rest" goes on.
- What has stayed after undoing is shown in the entry. After bringing back, only the answer of the server knows it, so that is a message that
  has to be closed.
- A new field of anything needs its name in `fields.ts`, and a new kind of thing its icon in `kinds.ts`. The compiler asks for both. The names for
  concepts and questions are those of the version history.

Links lead here from the settings, from each AI in them, and from the version history (`history/Writer.tsx`).

Tests: `outcome.test.ts`, `text-difference.test.ts`, `src/data/ai-activity.test.ts`, `tests/e2e/ai-activity.spec.ts`.
