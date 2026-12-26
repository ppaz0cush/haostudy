# What is expected of HaoStudy

This page says what has to be true, not how to get there. The steps, the tools and the design are your choice. Change whatever stands in the way of a
better result, these documents included. What counts is this:

## For whom

One person who does not read code. He keeps everything he learns here instead of in Notion, and prepares for technical interviews with it: every day, for
at least five years. He judges the product by using it. Nobody checks your work after you, so its quality is your responsibility.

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
- It holds with two tabs and two computers, without a connection, when something stops in the middle, after undo, and with Vietnamese, emojis, code, very long
  and empty texts.
- `npm run check` and `npm run test:e2e` pass, and `npm run test:perf` when something could have become slower. What is new or repaired has a test that fails
  without it.
- Every backup that was ever made still opens with everything in it, and the version from before can work with the new data
  ([what is stored](docs/database.md)).
- `openspec/specs` says what the app does now, and `docs/STATUS.md` where the project stands, what is unfinished, and what comes next.
- The first line of the commit says what changes for him, because the app shows him these lines.

## Only when he asks for it

Publishing, pushing, merging into `main`, touching his real data, spending money, and showing anything to others that is private now.

## What you cannot know

- **His real data** is on the website, at port 5180 and in the folder `~/.haostudy`. Try nothing out there. `npm run dev` has data of its own, at port 5181 or at
  the one in `PORT`.
- **The website:** its address and account numbers are in `~/.config/haostudy/website.env` on his computer. `npm run release` publishes a commit that
  GitHub has checked, and makes a copy of his data before ([publishing](docs/deployment.md)).
- **This repository is public.** No secrets, no personal details and not the address of the website, neither in files nor in commits.
- **The free plan** allows 10 ms of computing for each request, and 100,000 written rows a day for all his projects together
  ([limits](docs/deployment.md#costs-and-limits)).
- **His computer** is Windows with WSL. Too many tests at once have brought it down: with several agents, each one needs a worktree, a `PORT`, and
  `VITEST_MAX_WORKERS=4 E2E_WORKERS=2`. Its clock can jump back, and `/tmp` is empty after a restart.
- **Every commit is checked** by a hook, except for those of a rebase or cherry-pick. It does not run the scenarios. Never pass it with `--no-verify`.

## Where it is written down

| Question                                     | Place                                                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where are we, what is next?                  | [status](docs/STATUS.md), [backlog](docs/BACKLOG.md)                                                                                              |
| What does the app do?                        | `openspec/specs`, one folder for each capability                                                                                                  |
| How is it built, and why?                    | [architecture](docs/architecture.md), the `README.md` of each folder in `src`, `server`, `mcp` and `tools`, [decisions](docs/decisions/README.md) |
| What do the data mean, how are they stored?  | [domain](docs/domain.md), [database](docs/database.md)                                                                                            |
| Which commands and tests are there?          | [testing](docs/testing.md), [libraries](docs/libraries.md)                                                                                        |
| How to run, repair, save and publish it?     | [maintenance](docs/maintenance.md), [backups](docs/backup.md), [publishing](docs/deployment.md)                                                   |
| How do I read or change what he has written? | [the API](docs/api.md)                                                                                                                            |

`.github/skills` has notes that Copilot keeps for itself, because it looks after the project at present. Nothing depends on them: ignore them if you like, and
delete them when it leaves.
