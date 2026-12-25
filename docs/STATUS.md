# Status

_Last updated: 2026-12-25. Update this file at the end of every working session. Keep it short: replace what is no longer news, because
Git has the history. A test limits its length._

**Phase:** the frontend is complete and stores everything locally. The user is evaluating it in daily use. Backend
development has not started and needs the user's go-ahead.

## What there is

Everything in `openspec/specs` works: knowledge, documents, drawings, boards, questions, practice, exploration, settings, and AI
access. All checks, scenarios and performance targets pass (see [testing.md](testing.md)).

## Latest changes

An audit on 2026-12-25 looked for ways to lose content and for risks of development by AI agents. All 17 problems are fixed, each
with a test that failed before:

- **Writing.** A document can be open on the page, in the side panel and in several tabs; nothing written is lost. Text in fields is saved
  however the user leaves them. Images from websites are stored, not only linked. The reading view shows everything.
- **Undo.** It keeps what was changed or used since it was created, and says so. It never removes what another tab wrote. On a
  board it covers what was done elsewhere, too. Rating again after hiding the answer is a second review, and two concepts can have several
  connections.
- **Data.** Replaced data stays until the user deletes it. An update copies everything first, and an older version refuses newer data.
  Backups are ZIP archives and are tried before the user gets them. A reminder appears after a week. Error screens offer to
  download everything ([decision](decisions/0009-backups-and-updates.md)).
- **AI access.** An assistant cannot open a page while the user is writing. The app starts without the packages for it.
- **Development.** `npm run check` runs before every commit and merge. Tests never touch the running app. Settings show the version.

What the audit found beyond that is in the [backlog](BACKLOG.md#small-findings).

## Now

Waiting for feedback from real use. Turn each piece of feedback into an entry under "Next" in
[BACKLOG.md](BACKLOG.md), or fix it right away when it is small.

The repository exists only on this computer. A private remote would protect it; that is the user's decision.

## Known limitations

- The data exists only in one browser on one computer. Backups are manual (Settings, Data and backup).
- Search covers titles and descriptions, not the text of documents and drawings. The plain text is stored already.
- The layout is made for a desktop window. It adapts down to about 1,000 pixels; phones are not supported.
- AI assistants only reach the app while it is open in a tab, cannot change data, and get the screen as text, not as a picture.
- Undo history ends when the app is closed.
- The demo content for topics other than Redis was written by a smaller model and only spot-checked. Do not
  learn from it without verifying.

## Things to know

- The user's own data is on port 5180 in their browser. Never clear or use that origin for tests.
- The data version is 6. Versions of the app from before 2026-12-25 do not refuse newer data and cannot restore ZIP archives,
  so do not go back to them after the next change of the data version.
- Dependencies are pinned, and `.npmrc` refuses versions younger than three days.
- The clock of WSL may jump back by seconds when it disagrees with Windows. Never let times alone decide what is newer; unit tests get a
  clock that only goes forward (`src/shared/testing/steady-clock.ts`).
