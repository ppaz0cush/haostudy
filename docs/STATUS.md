# Status

_Last updated: 2026-12-24. Update this file at the end of every working session._

**Phase:** the frontend is complete and stores everything locally. The user is evaluating it in daily use. Backend
development has not started and needs the user's go-ahead.

## Done

| Milestone                                       | State |
| ----------------------------------------------- | ----- |
| FE-00 Foundation, decisions, agent workflow     | done  |
| FE-01 Shell, navigation, design system          | done  |
| FE-02 Domain, local persistence, demo content   | done  |
| FE-03 Knowledge table and side panel            | done  |
| FE-04 Rich-text documents                       | done  |
| FE-05 Boards                                    | done  |
| FE-06 Relationships and exploration             | done  |
| FE-07 Questions                                 | done  |
| FE-08 Topic pages, practice, cross-navigation   | done  |
| FE-09 UX refinement, regression and performance | done  |

What each part does is specified in `openspec/specs`. All checks, end-to-end scenarios and performance targets pass
(see [testing.md](testing.md)).

## Added since

- Drawings inside documents and answers, with Excalidraw (2026-12-24, [decision](decisions/0007-drawings.md)). This is schema
  version 2. Do not go back to an older build afterwards: it opens the data, but its backups leave drawings out, and its
  clean-up deletes their images.

## Now

Waiting for feedback from real use. Turn each piece of feedback into an entry under "Next" in
[BACKLOG.md](BACKLOG.md), or fix it right away when it is small.

## Known limitations

- The data exists only in one browser on one computer. Backups are manual (Settings, Data and backup).
- Search covers titles and descriptions, not the text of documents. The plain text is stored already.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- Undo history ends when the app is closed.
- The text inside of drawings is stored (`plainText`) but not searched yet, and there is no list of all drawings.
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser. Never clear or use that origin for tests.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
