# 0011 The user's data in a folder of its own, and tools that run the app's code

**Context.** The local server stores everything in files of Cloudflare's runtime. By default they are in the project, where a cleaned folder or
`git clean` deletes them. The name of the database is derived from an id in `wrangler.jsonc`: when it changes, the runtime creates an
empty database without a word. And a backup has to be of use when neither Cloudflare nor this app exists any more.

**Decision.**

- _The data is in `~/.haostudy`,_ with the copies from before updates and what a restore has replaced. The project can be deleted at any time.
- _`npm start` looks before it opens._ It refuses to start with an empty database when there is data in the folder, with data of a newer
  version, and with a damaged database. The id is pinned and tested.
- _Tools are scripts in Node that load the code of the app and the server_ through Vite (`loadTypeScript`). Checking a record, reading a
  backup and writing Markdown exist once. The price is a second for each start of a command.
- _Reading works on a copy that SQLite makes_ (`backup` of `node:sqlite`). It is exact while the app is writing, which copying files is not.
  Whoever writes needs the app to be stopped: its runtime does not wait for others, so it could not save at that moment. A lock file in the data folder decides; the
  system releases it when a program ends in whatever way.
- _A backup contains everything three times:_ as JSON for this app, as SQL for any other program, as pages for people. Each is easy to
  write, and each still helps when the others do not.
- _A dump of our own._ `wrangler d1 export` damages texts with a line break and `\n` in them, and long documents cannot be read back.
- _Nothing repairs on its own._ `integrity` reports. Only `clean-files` deletes, after asking, and `backup --tidy` older backups.
- _The published app is read through its own API with a key,_ page by page, because the rights for the database at Cloudflare would be the
  rights to delete it.

**Considered**

- _Wrangler for everything:_ it applies the migrations here. It cannot read while the app runs, knows nothing about files, and has the fault above.
- _A library for SQLite or a compiled program:_ Node has SQLite built in since version 22. Nothing to install.
- _Encrypted archives:_ a forgotten password would destroy the only copy. Whoever copies to a cloud can encrypt there (rclone).
- _The scheduler of the system for a copy every day:_ it was the way until December 2026, but nobody had switched it on, because its commands are
  hard to understand. Now the program around the app does it while it runs; when it does not run, nothing changes.

**Consequences.** `node:sqlite` still counts as experimental, so its warning is switched off and the tests cover what we use. A backup
is read into memory as one text, which works up to 500 MB of SQL, as much as the free plan can store. The archive has no parts, so it ends at 4 GB.
