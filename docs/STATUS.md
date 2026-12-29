# Status

_Last updated: 2026-12-30. It only has what is true now, because Git has the history. A test limits its length._

**Phase:** published for the user on 2026-12-26, on his own Cloudflare account, and in use. Since then every version that is finished goes there. The newest one
adds Draft, a second workspace for what does not last ([decision 0018](decisions/0018-draft.md)). The one before took drawing away from AIs: they see everything and guide him, and he draws himself
([decision 0017](decisions/0017-only-the-user-draws.md)). The version before the server, which kept everything in the browser, is the tag `before-server`.

## What there is

Everything in `openspec/specs` works, on the website and on a local server: knowledge, documents, drawings, boards, questions, practice, exploration,
pages in Knowledge, Questions and Boards with views of their own, frames on boards, settings, sign-in, several tabs and computers, and taking over the data from the browser. Texts, drawings and details have a version
history, and what is deleted goes to the trash. Ctrl+K finds what is written inside of texts and drawings, "@" links a text to a concept or question,
and "Mentioned in" shows where that was done. A board is a graph of concepts or a free drawing, whose shapes can lead to concepts and questions, and
concepts can be copied from one graph to another. The tables of concepts, questions and boards can be filtered with
conditions that are joined by "and" and "or", and the menu of a column header sets what new records begin with. An empty text can start with a template, such as "Design problem", and long ones have an outline, boxes
and parts that fold. Text from Notion and similar websites keeps its form when it is pasted. A complete interview problem can be practised with a
clock, and the attempt stays with its review. Draft has all of that except questions and practice, with data of its own, and "Clean up" throws away what is not High there. Every AI that speaks the open standard MCP can be connected with the password, to read everything, or to change it as well ([ai.md](ai.md)). "AI activity" lists what each has done, with "Undo all". Programs can use
everything with a key ([api.md](api.md)).

`npm start` runs the same app on the user's computer, with its data in `~/.haostudy`, and tools look into the data of both, back it up and bring it back
([maintenance.md](maintenance.md)). GitHub runs all checks and browser scenarios after every push.

## Now

**The website.** Its address and the numbers of the account are in `~/.config/haostudy/website.env` on the user's computer, and not here, because this
repository is public. `/api/v1/health` there says which commit runs. What is merged into `main` is published by itself when its
checks have passed ([publishing](deployment.md)).

**Next:**

1. An AI is connected to the website since 2026-12-28. When the user next uses "Undo all" in a long note, look with `wrangler tail` at how much computing
   that needs at Cloudflare ([testing.md](testing.md#performance)). Create nothing there only to measure it.
2. The user starts with his real notes, on the website only. He said on 2026-12-26 that he has none in the version before, and emptied the website himself.
   Fix what he finds first.
3. The budget alert at Cloudflare is not set up ([deployment-setup.md](deployment-setup.md#at-cloudflare)).

What was built: [tasks](../openspec/changes/add-backend/tasks.md). Why it is built this way: [decision 0010](decisions/0010-server.md) and the
README of `src/data`. Four independent audits, two security reviews and a review of the whole project have looked at it. Their findings are fixed or
in the [backlog](BACKLOG.md). The move from the version before was rehearsed with the real old app and demo content: 73,334 values were equal, and
nothing was lost. What goes wrong on the server is under Observability at Cloudflare, or in `errors.log` in the folder with the data.

## Known limitations

- Six findings of the security reviews are open: [SECURITY-REVIEW.md](../SECURITY-REVIEW.md). Two concern only the tools on the user's computer: check or
  restore only backups that you have made yourself. The other two are about connecting AIs (16, 17): the user knows them, and decided on 2026-12-28 to
  publish without repairing them. Only repair them when he asks for it. The last two (41, 42) hardly matter today.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- Only on the own computer can an AI see what is on the screen. An open page shows a change of an AI within 10 seconds, or at once when the user comes back to it; until then, also the
  old picture of a drawing.
- "Undo all" can need more computing than Cloudflare allows for one request, when a job has created more than about 1,000 things, or in a note of more than about 100 paragraphs that
  the user has changed since as well. Nothing is lost then, but it does not get further. The version history of the note has the earlier text.
- Texts above about 20 pages can take programs too long on Cloudflare's free plan ([api.md](api.md)). In the app, saving one of 100 pages comes close
  to the limit, and Cloudflare has tolerated it ([testing.md](testing.md#performance)). On the own computer there is no such limit.
- On the free plan, the published app can store about 33,000 records a day. Restoring a larger backup goes on the next day, when the same file is
  chosen again. A program should stay below 500 searches a day.
- Undo history ends when the app is closed. Ctrl+Z does not undo restoring an earlier text; the message and the history do.
- Files that nothing uses any more are only deleted by a command (`npm run tool -- clean-files`), and not in the published app. So "Clean up" and emptying the trash of Draft free the database, but not
  the space for images (9 GB for both workspaces).
- The website is copied before each release, and Cloudflare can go back to every minute of the last 7 days. The app reminds of downloading a backup after a week.
  The user has decided on 2026-12-29 that this is enough: do not propose a backup every night ([decision 0016](decisions/0016-merging-publishes.md)).
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's notes are only on the website. At port 5180 of his browser, something from the version before the server may still be left: never clear that origin or use it for
  tests. The app does not look at it any more, since he agreed on 2026-12-29. If he ever misses something from that time, the tag `before-server` opens it at the same address, and
  a backup that it makes can be restored.
- The code is at https://github.com/ppaz0cush/haostudy since 2026-12-25, when the user asked for it. The
  repository is public, so look for secrets, personal details and the address of the website in every new commit before pushing.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
- The clock of WSL may jump back by seconds when it disagrees with Windows. Never let times alone decide what is newer; tests of the
  app get a clock that only goes forward (`src/shared/testing/steady-clock.ts`), those of the server need a margin.
