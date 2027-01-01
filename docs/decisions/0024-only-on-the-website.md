# 0024 The app is on the website only, and tools run its code

_Replaces 0011 and 0013, which are in Git._

**Context.** Until December 2026, the app ran on his own computer every day, and then on the website. Both had data of their own. Everything around the local one (finished versions beside the data, updates with a
click, a backup every day, a second folder, starting with Windows) was as large as all other tools together, and he has used only the website since 2026-12-26.

**Decision.**

- _His data is in one place,_ the website. On a computer, the app runs for developing and for showing a version: `npm start -- --data <folder> --app <folder> --port <number>`. Whoever starts something names the data, so nobody
  opens other data by accident.
- _Tools are scripts in Node that load the code of the app and the server_ through Vite (`loadTypeScript`). Checking a record, reading a backup and writing Markdown exist once. The price is a second for each start of a command.
- _Reading works on a copy that SQLite makes_ (`backup` of `node:sqlite`). It is exact while the app is writing, which copying files is not.
- _The website is read through its own API with a key,_ page by page, because the rights for the database at Cloudflare would be the rights to delete it.
- _A backup contains everything three times:_ as JSON for this app, as SQL for any other program, as pages for people. Each is easy to write, and each still helps when the others do not.
- _A dump of our own._ `wrangler d1 export` damages texts with a line break and `\n` in them, and long documents cannot be read back.
- _Nothing repairs or replaces on its own._ `integrity` reports, and `restore` takes only a new folder.

**Considered**

- _Keeping the local app as a way out when Cloudflare fails:_ it would have to be tried all the time to be worth something. A backup that opens in every browser is, and it can be restored with the two commands in [backup.md](../backup.md#restoring).
- _Wrangler for everything:_ it applies the migrations here. It knows nothing about files, and has the fault above.
- _Encrypted archives:_ a forgotten password would destroy the only copy. Whoever copies to a cloud can encrypt there.

**Consequences.** What he downloads in the settings is the only copy outside of Cloudflare that is made without an agent, so the reminder in the sidebar stays. `node:sqlite` still counts as experimental, so its warning is switched
off and the tests cover what we use. The archive has no parts, so it ends at 4 GB.
