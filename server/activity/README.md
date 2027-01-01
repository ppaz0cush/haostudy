# activity

What each AI and program has changed, so that the user can see it and take all of it back at once.

```
a change of a program ─► shared/edit.ts: saves it, and notes it for its job in the same step
"Undo all" ─► undo.ts: a portion of the notes ─► load.ts: what the rules look at ─► src/domain/undoing ─► saved like any other change
```

A **job** is what one AI has changed for one request of the user (`ai_jobs`). A **note** is what a job has made of one record until somebody
else has changed it: how it was before, and how it is after it (`ai_changes`). What it means to take them back is in
[docs/domain.md](../../docs/domain.md), "What an AI has done".

| Looking for                                                                | File                                                        |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Which job a change belongs to                                              | `jobs.ts`                                                   |
| Noting a change                                                            | `notes.ts`. The database does it, with what the log has got |
| Undoing and bringing back: the order of steps, and saving                  | `undo.ts`                                                   |
| What there is to do in a job, and how much work it is                      | `outline.ts`                                                |
| How far it has come, and what has stayed                                   | `progress.ts`                                               |
| Records, with what they refer to and what needs them                       | `records.ts`, `load.ts`, `uses.ts`                          |
| Texts and drawings                                                         | `contents.ts`                                               |
| What belongs to no workspace: settings, pages of Render                    | `settings.ts`, `pages.ts`, `OUTSIDE` in `outline.ts`        |
| Which other job is the reason why something stays                          | `reasons.ts`                                                |
| What programs and the page see: the list, one job, and why something stays | `list.ts`, `detail.ts`, `stays.ts`, `schema.ts`             |
| How things are called in it, and where to find them                        | `names.ts`, `owners.ts`, `things.ts`, `differences.ts`      |

## Rules

- **Nobody has to think of noting.** Whatever programs change goes through `edit`, `changeSettings` or `server/render/programs.ts`. Anything else that changes data for them
  has to add `noteChanges` to its batch.
- **The rules are in the domain, and know no database.** Here it is only decided what they have to see. When a rule looks at something else, `load.ts`
  has to load it: a table that was not loaded fails, but a record that is missing looks as if it was deleted.
- **What nobody has touched since is not read.** Its revision is the one in the note. So a graph of a hundred records costs little.
- **A job can take several requests** (`PORTION`), because the free plan allows 10 ms of computing. After each of them everything fits together, and a request that
  was stopped has done nothing. What the job has created goes at the end, and what others in the job need last (`src/domain/undoing/portions.ts`). So something old has its name back
  before what has taken its place is gone, and that does not count (`passing`). If it stays after all, because the user needs it by then, two are called the same until he renames one. Each
  request decides for what it takes back, with what is there then; what only a later one can know waits for that. All that they delete is one entry of the
  trash. To change the size, measure: `npx playwright test --project=perf server.spec`.
- **When somebody saves in between,** it starts again with what is there then. Two requests at the same moment therefore undo everything once.
- **What undoing has changed is noted as well,** for `<job>/undo`. Bringing back is undoing those notes by the same rules, and they are gone afterwards.
- **Nothing is guessed.** When an earlier version of a text is not there any more, the text stays as it is and the answer says so. Another job is only
  named when all that stays comes from it. In a text this is certain when nobody else has written in it since; who wrote which block is not
  looked up, because that takes reading two more versions for each job.
- **A text loses no passage of the user.** The rules check that at the end (`src/domain/undoing/text-rescue.ts`), in no matter which case. So all that the job
  has written in a text goes there together, also what was taken back by an earlier request.
- **An undone job gets no more changes.** When the same AI goes on, that is a new one. A change that was on its way when he pressed "Undo all" is refused
  by the database (`goOn` in `notes.ts`), and the answer tells the AI why, so that nothing appears again right after he has taken everything back.
- **A program may undo and bring back everything,** also what others did and what the user has undone himself, because he may ask it to. The description of the tool says that it has to be asked. The column `undone_by_user` of `ai_jobs` is from when that was refused, and nobody uses it.
- **What was deleted for good does not come back,** also when it was a version without notes that has deleted it: the daily tidying removes
  the notes about it (`server/history/retention.ts`).
- **Jobs belong to the data that they are about.** When all data are replaced, the list is empty, and it is there again when the user goes back to those from before.

## Something new in the app

A new field and a new kind of record are noted and taken back without any work here, by what `src/domain/references.ts` says about them. The compiler asks where the
new kind belongs in the list (`RANKS` in `things.ts`). Nothing reports:

- how it is called when it has no title or name, and where the user finds it (`NAMED_AFTER` and `FOUND_AT` in `names.ts`)
- that it cannot exist without something else (`PARTS` in `src/domain/operations/owners.ts`)
- a field that only follows from others, and tells nothing about somebody having worked on it (`UNSEEN` in `src/domain/undoing/record.ts`)

Tests: `npx vitest run --project server server/activity`, and for the rules `npx vitest run src/domain/undoing`. The two with `random` in their name try out
thousands of histories. Whoever changes a rule lets them run with many more, for texts with `SEEDS=300000`: some mistakes are in one of a million.
