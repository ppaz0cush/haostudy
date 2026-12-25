# Status

_Last updated: 2026-12-25. Update this file at the end of every working session._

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

- Created and modified dates can be set by hand for concepts, questions and boards (2026-12-24). This is schema version 3.
- Questions have a note for weak points (2026-12-25). This is schema version 4.
- Concepts are New, Editing, Learning or Solid, and questions no longer show a difficulty (2026-12-25). This is schema version 5.
  "Not started" became New and "Needs review" became Editing. The difficulty is still stored.
- Questions have the same statuses as concepts (2026-12-25). This is schema version 6. Existing questions started as New.
- Topics can be renamed, recolored and deleted wherever they are chosen, and from the sidebar (2026-12-25).
- Saved views stay in one line however many there are; the rest is in a searchable list. Tabs can be dragged (2026-12-25).
- A question can be shown as a graph with its concepts (2026-12-24, `/explore/<question id>`).
- AI assistants can read everything and open pages through MCP (2026-12-24, [decision](decisions/0008-ai-access.md)). Off until it is
  switched on in Settings, AI access. Tried with Copilot CLI.

## Now

Waiting for feedback from real use. Turn each piece of feedback into an entry under "Next" in
[BACKLOG.md](BACKLOG.md), or fix it right away when it is small.

## Known limitations

- The data exists only in one browser on one computer. Backups are manual (Settings, Data and backup).
- Search covers titles and descriptions, not the text of documents. The plain text is stored already.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- AI assistants only reach the app while it is open in a tab, cannot change data, and get the screen as text, not as a picture.
- Undo history ends when the app is closed.
- The text inside of drawings is stored (`plainText`) but not searched yet, and there is no list of all drawings.
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser. Never clear or use that origin for tests.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
