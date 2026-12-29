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

- He can do what he has asked for. You have used it yourself in a real browser, in both themes, also in the wrong way, and it is still there after a reload.
- An AI that is connected can do it as well, as far as it may: everything that he can do in the app has a tool (`server/ai/README.md`). Tests in `npm run check` name
  what was forgotten. "Nobody has made a tool yet" is no reason for an exception.
- It holds with two tabs and two computers, without a connection, when something stops in the middle, after undo, and with Vietnamese, emojis, code, very long
  and empty texts.
- `npm run check` and `npm run test:e2e` pass. So do `npx vitest run --project tools` when stored data, tools or libraries have changed, and `npm run test:perf`
  when something could have become slower. What is new or repaired has a test that fails without it.
  For all scenarios together and the tools, a green "Check" at GitHub is enough.
- Every backup that was ever made still opens with everything in it, and the website can go back to the version from before without losing anything
  ([what is stored](docs/database.md)).
- What was moved, restored or converted is complete because every value was compared (`npm run tool -- compare`), not because the numbers look right.
- `openspec/specs` says what the app does now, and `docs/STATUS.md` where the project stands, what is unfinished, and what comes next.
- The first line of the commit says what changes for him: `feat(boards): …`, `fix(search): …`.

## Only when he asks for it

Merging into `main`, which publishes, going back, pushing, touching his real data, spending money, and showing anything to others that is private now. A question such
as "can we go back?" is not an order yet.

## What you cannot know

- **His real data** can be on the website, at port 5180 of his browser and in the folder `~/.haostudy`; [status](docs/STATUS.md) says where it is now. Try nothing out in any
  of them. `npm run dev` has data of its own, at port 5181 or at the one in `PORT`.
- **`main` is the truth.** Whatever comes to it is published by itself as soon as its checks have passed. Start every piece of work from the
  newest `main`, on a branch of its own, and bring it back when he wants it. The version without a server is only the tag `before-server`.
- **The website:** its address and account numbers are in `~/.config/haostudy/website.env` on his computer. GitHub publishes with the
  workflow "Deploy", and makes a copy of his data before. After a merge, wait until it is green, and tell him what is different now ([publishing](docs/deployment.md)).
- **This repository is public.** No secrets, no personal details and not the address of the website, neither in files nor in commits.
- **The free plan** allows 10 ms of computing for each request, and 100,000 written rows a day for all his projects together
  ([limits](docs/deployment.md#costs-and-limits)).
- **His computer** is Windows with WSL. Too many tests at once have brought it down: with several agents, each one needs a worktree, a `PORT`, and
  `VITEST_MAX_WORKERS=4 E2E_WORKERS=2`. Its clock can jump back, and `/tmp` is empty after a restart.
- **Every commit has passed `npm run check`:** a hook sees to that, except for those of a rebase, cherry-pick or revert. It does not run the scenarios.

## Where it is written down

| Question                                            | Place                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Where are we, what is next?                         | [status](docs/STATUS.md), [backlog](docs/BACKLOG.md)                                                                                       |
| What does the app do?                               | `openspec/specs`, one folder for each capability                                                                                           |
| What is expected of a new property, action or page? | [UX](docs/ux.md#what-everything-new-has), [database](docs/database.md#what-has-to-be-true-after-a-change), the `README.md` of the feature  |
| How is it built, and why?                           | [architecture](docs/architecture.md), the `README.md` of each folder in `src`, `server` and `tools`, [decisions](docs/decisions/README.md) |
| What do the data mean, how are they stored?         | [domain](docs/domain.md), [database](docs/database.md)                                                                                     |
| Which tests and libraries are there?                | [testing](docs/testing.md), [libraries](docs/libraries.md)                                                                                 |
| The website: publishing, going back, limits         | [publishing](docs/deployment.md)                                                                                                           |
| The app on his computer: running, repairing, saving | [maintenance](docs/maintenance.md), [backups](docs/backup.md)                                                                              |
| How do I read or change what he has written?        | [the API](docs/api.md)                                                                                                                     |
| What can AIs do, how are they connected?            | [AI and HaoStudy](docs/ai.md); the tools: `server/ai/README.md`, the sign-in: `server/connect/README.md`                                   |

`.github/skills` has notes that Copilot keeps for itself, because it looks after the project at present. Nothing depends on them: ignore them if you like, and
delete them when it leaves.
