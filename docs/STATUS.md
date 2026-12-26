# Status

_Last updated: 2026-12-26. Update this file at the end of every working session. Keep it short: replace what is no longer news, because
Git has the history. A test limits its length._

**Phase:** published for the user on 2026-12-26, on his own Cloudflare account, from the branch `feat/backend`. He is about to bring his notes
there. Until he has, his notes are in the version before, which keeps everything in the browser (branch `main`, port 5180).

## What there is

Everything in `openspec/specs` works, on the website and on a local server: knowledge, documents, drawings, boards, questions, practice, exploration,
settings, sign-in, several tabs and computers, and taking over the data from the browser. Texts, drawings and details have a version
history, and what is deleted goes to the trash. Ctrl+K finds what is written inside of texts and drawings, "@" links a text to a concept or question,
and "Mentioned in" shows where that was done. An empty text can start with a template, such as "Design problem", and long ones have an outline, boxes
and parts that fold. Text from Notion and similar websites keeps its form when it is pasted. A complete interview problem can be practised with a
clock, and the attempt stays with its review. Programs and AI agents can use everything with a key ([api.md](api.md)).

`npm start` runs the same app on the user's computer, with its data in `~/.haostudy`, and tools look into the data of both, back it up and bring it back
([maintenance.md](maintenance.md)). GitHub runs all checks and browser scenarios after every push.

## Now

**The website.** Its address and the numbers of the account are in `~/.config/haostudy/website.env` on the user's computer, and not here, because this
repository is public. `/api/v1/health` there says which commit runs. `npm run release` publishes, only when the user asks for it ([publishing](deployment.md)).

**Next:**

1. The user brings his notes: in the version before, Settings, Data and backup, he downloads a backup; on the website, he restores it, and compares the
   numbers. From then on he uses only the website. Fix what he finds first.
2. When he says that everything is there: ask whether `feat/backend` may become `main`. It has to before anybody else works on this project, because
   `main` is what an agent sees first. The folder of the user is on `main`, and `npm start` there would then start the new version with data of its
   own, which he does not need any more.
3. Ask about a backup every night: at GitHub it needs a token that only he can create, on his computer a key of the app ([deployment.md](deployment.md)).

What was built: [tasks](../openspec/changes/add-backend/tasks.md). Why it is built this way: [decision 0010](decisions/0010-server.md) and the
README of `src/data`. Four independent audits, two security reviews and a review of the whole project have looked at it. Their findings are fixed or
in the [backlog](BACKLOG.md). The move from the version before was rehearsed with the real old app and demo content: 73,334 values were equal, and
nothing was lost. What goes wrong on the server is under Observability at Cloudflare, or in `errors.log` in the folder with the data.

## Known limitations

- Two findings of the security review are open: [SECURITY-REVIEW.md](../SECURITY-REVIEW.md). Both concern only the tools on the user's computer: check or
  restore only backups that you have made yourself.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- AI assistants that use MCP only reach the app while it is open in a tab, and cannot change data. With a key, the API can do both.
- Texts above about 20 pages can take programs too long on Cloudflare's free plan ([api.md](api.md)). In the app, saving one of 100 pages comes close
  to the limit, and Cloudflare has tolerated it ([testing.md](testing.md#performance)). On the own computer there is no such limit.
- On the free plan, the published app can store about 33,000 records a day. Restoring a larger backup goes on the next day, when the same file is
  chosen again. A program should stay below 500 searches a day.
- Undo history ends when the app is closed. Ctrl+Z does not undo restoring an earlier text; the message and the history do.
- Files that nothing uses any more are only deleted by a command (`npm run tool -- clean-files`), and not in the published app.
- The website makes no backup on its own, except for a copy before each release. Cloudflare can go back to every minute of the last 7 days, and the app reminds of
  downloading one after a week. One every night needs the user ([deployment.md](deployment.md#backup-every-night)).
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser, in the database of the version before the server. Never clear or use that
  origin for tests. The new version only reads that database, and never changes it.
- The code is at https://github.com/ppaz0cush/haostudy since 2026-12-25, when the user asked for it: `main` and `feat/backend`. The
  repository is public, so look for secrets, personal details and the address of the website in every new commit before pushing.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
- The clock of WSL may jump back by seconds when it disagrees with Windows. Never let times alone decide what is newer; tests of the
  app get a clock that only goes forward (`src/shared/testing/steady-clock.ts`), those of the server need a margin.
