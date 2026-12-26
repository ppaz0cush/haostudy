# simulation

Random histories find ways to lose data that nobody has thought of. Tabs on two computers and a program write, delete, undo, restore,
go offline, lose answers, crash and replace all data at random, against the real server. At the end, everything that was typed must still
be in the data, the history, the trash, an earlier version or a journal, and nothing twice. All tabs must show what is stored, and reviews,
files, boards and connections must be right, partly also in data that was put aside.

`npm run check` repeats the same few histories. A change to `src/data/persistence`, `sync.ts`, `merge.ts`, `recovery.ts`, `belongings.ts` or
`server/workspaces` is finished when it has survived hundreds of new ones, about two in a second. Each command takes others, so several can run at the same time:

```bash
HISTORIES=500 npx vitest run src/data/simulation
SEED=123 npx vitest run src/data/simulation               # one of them again
SEED=123 WORD=title4 npx vitest run src/data/simulation   # and where this word is after each step
```

When one fails, the output has its seed and all that has happened. The same seed leads to the same history, because time is simulated and
chance comes from the seed. That is only true for the same code: after a change to the app, the seed can lead to another history.
Keep what you find as a short test next to the file that was wrong. A new kind of step belongs into `steps.ts`, with its weight.

Not covered: requests that take too long, backups as ZIP files, drawings within texts, and everything that only a real browser does. For
that, there is `tests/e2e/accidents.spec.ts`.

**What can still get lost.** Chrome writes its storage to the disk only every five seconds. What is not saved on the server yet survives a tab
that is closed or crashes, but not always a browser that is killed or a power failure. While the server answers, that is about the last second,
and up to eight while somebody types without a pause. Without a server it can be the last minute.
