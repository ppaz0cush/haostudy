# What is expected of HaoStudy

This page says what has to be true, not how to get there. The steps, the tools and the design are your choice. Change whatever stands in the way of a
better result, these documents included. What counts is this:

## For whom

One person who does not read code. He keeps everything he learns here instead of in Notion, and prepares for technical interviews with it: every day, for
at least five years. He judges the product by using it. Nobody checks your work after you, so its quality is your responsibility.

**He uses it on a computer only. Mobile is not supported, and does not need to be:** do not design, build or test anything for phones, tablets or touch, and
do not report its absence as a problem. A desktop window down to about 1,000 pixels wide still has to work.

## What he expects

1. **Nothing he has written is ever lost or changed**, not by an update, a crash, a lost connection, a second tab or his own mistake. What he deletes can be
   brought back. Nobody corrects, shortens or tidies up his words without being asked.
2. **It feels immediate and quiet**, like Linear or Excalidraw. The numbers are in [testing](docs/testing.md#performance), the look and the behavior in
   [UX](docs/ux.md).
3. **What worked yesterday works today**, at the same address and with the same keys.
4. **It is private and free.** Nobody else can read it, and it stays within the free plan of Cloudflare.
5. **It can change every week.** A wish becomes a finished feature soon, because parts do not depend on each other without need, nothing is more
   complicated than today requires, libraries can be replaced, and an agent who knows nothing finds everything in this repository.
6. **Plain words.** Tell him in a few sentences what is different for him, what does not work, and what he has to decide, with your recommendation.

## When a change is finished

- He can do what he has asked for, in both [workspaces](docs/model.md#workspaces), Tech and Life, unless he wants it hidden in one, or it is about practice, which Life does not have. You have used it yourself in a real browser, in both themes, also in the wrong way, and it is still there after a reload.
- An AI that is connected can do it as well, as far as it may: everything that he can do in the app has a tool (`server/ai/README.md`), except drawing, which [only he does](docs/decisions/0017-only-the-user-draws.md), and [Render](docs/decisions/0020-render.md). Tests in `npm run check` name
  what was forgotten. "Nobody has made a tool yet" is no reason for an exception.
- It holds with two tabs and two computers, without a connection, when something stops in the middle, after undo, and with Vietnamese, emojis, code, very long
  and empty texts.
- **Do not waste time with tests** (his rule since 2027-01-02). While working, run only those of the part that you change ([which ones](docs/testing.md#which-tests-belong-to-what)). Everything runs once, at GitHub, after the push and before the merge into `main`. Only who changes saving, undo, several tabs or the database also runs their
  tests before he is finished. `npm run test:perf` only when something could have become slower. What is new or repaired has a test that fails without it, where his writing could be lost or a stranger could see something.
- Every backup made since Tech and Life (January 2027) still opens with everything in it, and the website can go back to the version from before without losing anything, as far back as to the first one with them
  ([what is stored](docs/database.md)).
- What was moved, restored or converted is complete because every value was compared (`npm run tool -- compare`), not because the numbers look right.
- The page "How it works" in the settings says what is true now, in simple words. He looks there when he has forgotten something, so a change that it does not know is not finished.
  It is for looking something up, not for learning the app, and stays short (about 600 words besides its diagram): whoever adds a line looks for one that can go. What one sees while using the app does not belong there.
- `openspec/specs` says what the app does now, and `docs/STATUS.md` where the project stands and what comes next.
- The first line of the commit and the title of the pull request say what changes for him: `feat(tables): …`, `fix(search): …`.

## Only when he asks for it

**No new features that he has not requested. Ask him first** (his rule since 2027-01-02). That also goes for small ones: another button, menu entry, key, setting, option or page, and for anything that comes along with what he has asked for. Have you an idea, then tell him in one sentence and wait for his answer. Without asking,
you repair mistakes, and do what his wish needs to work and to lose nothing. When he wants to discuss something, change nothing until he says "build it".

**Never take away something that he had without telling him before,** also not as a part of something else, such as groups in tables that went with the cards (2027-01-01). Name it, and wait for his answer.

Pushing, opening a pull request, merging into `main`, which publishes, going back, touching his real data, spending money, and showing anything to others that is private now. A question such
as "can we go back?" is not an order yet.

## What you cannot know

- **Before you change a part, read why it is there:** [the model](docs/model.md), its decision, its spec, and `git log` of its files. Much of it he has asked for himself, and it looks like an accident only to somebody who has not read it.
- **His real data** is on the website, and nowhere else. Try nothing out there. HaoStudy tools that you have yourself, such as `save_concepts`, change the website: use them only when he asks for something in his notes. Example content is invented and need not be correct. `npm run dev` has data of
  its own, [also for trying it as an AI](server/ai/README.md#adding-something), and says at which address.
- **`main` is the truth,** the one at GitHub: that of a folder here is often days old (`git fetch`, then `origin/main`). Whatever comes to it is published by itself as soon as its checks have passed. Start every piece of work from the
  newest one, on a branch of its own. It comes back when he says so, and only through a pull request that is squashed into one commit. Request no reviewer at GitHub: nobody
  else is there, and he gets an e-mail that he does not want.
- **Any agent can be stopped at any moment, and the next one cannot read your conversation.** So commit early and often on your own branch, and say in the message of the last commit what he has asked for and
  decided, what is done, what is missing and what did not work. Go on with somebody else's work only when he says so. It is in that agent's worktree, often without a pull request. When its files or its last commit are younger than an hour or two, its agent may still be working: then leave it alone.
- **The website:** its address and account numbers are in `~/.config/haostudy/website.env` on his computer. GitHub publishes with the
  workflow "Deploy", and makes a copy of his data before. After a merge, wait until it is green, and tell him what is different now ([publishing](docs/deployment.md)).
- **This repository is public,** with everything that you push. No secrets, no personal details and not the address of the website, neither in files nor in commits or pull requests.
- **The free plan** allows 10 ms of computing for each request, and 100,000 written rows a day for all his projects together
  ([limits](docs/deployment.md#costs-and-limits)).
- **His computer** is Windows with WSL. Too many tests at once have brought it down: with several agents, each one needs a worktree with its own `npm ci`,
  and `VITEST_MAX_WORKERS=4 E2E_WORKERS=2`. Its clock can jump back, and `/tmp` is empty after a restart.
- **A commit runs only the quick checks** (`npm run check:quick`: types, lint, format, module boundaries), and no test. Only unfinished work may contain what does not pass them (`--no-verify`).

## Where it is written down

| Question                                            | Place                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Where are we, what is next?                         | [status](docs/STATUS.md), [backlog](docs/BACKLOG.md)                                                                                       |
| What do others work on, what was left unfinished?   | `git worktree list`, and `gh pr list --author @me`, where a draft is unfinished                                                            |
| What does he want the app to be?                    | [the model](docs/model.md), in his words. It decides                                                                                       |
| How do I get it to run in a fresh copy?             | [README](README.md#development)                                                                                                            |
| What does the app do?                               | `openspec/specs`, one folder for each capability                                                                                           |
| What is expected of a new property, action or page? | [UX](docs/ux.md#what-everything-new-has), [database](docs/database.md#what-has-to-be-true-after-a-change), the `README.md` of the feature  |
| How is it built, and why?                           | [architecture](docs/architecture.md), the `README.md` of each folder in `src`, `server` and `tools`, [decisions](docs/decisions/README.md) |
| What do the data mean, how are they stored?         | [domain](docs/domain.md), [database](docs/database.md)                                                                                     |
| Which tests and libraries are there?                | [testing](docs/testing.md), [libraries](docs/libraries.md)                                                                                 |
| The website: publishing, going back, limits         | [publishing](docs/deployment.md)                                                                                                           |
| What is known to be open about security?            | [security](docs/security.md)                                                                                                               |
| Showing him a version, looking into data, saving it | [maintenance](docs/maintenance.md), [backups](docs/backup.md)                                                                              |
| How do I read or change what he has written?        | [the API](docs/api.md)                                                                                                                     |
| What can AIs do, how are they connected?            | [AI and HaoStudy](docs/ai.md); the tools: `server/ai/README.md`, the sign-in: `server/connect/README.md`                                   |

What is true for every agent stands here and in these documents, never in the files of one of them. `.github/skills` only leads Copilot to the right document, because it looks after the project at
present, and `.gemini/settings.json` leads Gemini CLI to this page. Delete them when nobody uses them any more.
