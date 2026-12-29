# 0009 Backups as archives, copies before every update

_Since 2026-12-25 a server keeps the data: [0010](0010-server.md). Backups as ZIP archives, the trial before one is handed over, `rescue.ts` and refusing newer data still hold. Copies before an update are made by the tools
([0011](0011-tools-and-data-on-this-computer.md)) and before each release ([0016](0016-merging-publishes.md))._

**Context.** The knowledge of years is in one database in one browser. An audit found four ways to lose it. Whoever replaced
everything twice, for example by choosing the wrong file first, had lost the original. An update that changed how data is stored had
no way back. An older version opened newer data without a word and damaged it. And a backup was one text with all images in it,
which no browser can create beyond half a gigabyte; nothing told the user.

**Decision.**

- _Data is put aside inside the database._ What is replaced stays until the user deletes it. An update copies all records in the
  same transaction before it changes the first one. The copies are single records of the `meta` table. A table of their own would
  have been a new data version, which older versions of the app cannot open.
- _Files are not copied before an update._ They never change, and a full disk or one unreadable image would otherwise prevent
  every start of the app.
- _Data of a newer version is refused._ The database library opens it silently, so the app checks the version itself.
- _A backup is a ZIP archive_ with the records in one JSON file and every image as a file of its own. It is restored on trial before the
  user gets it. Any program can open it, also in ten years and without this app.
- _There is an emergency exit._ `rescue.ts` reads the current data without the rest of the data layer, in whatever version it has.
  Earlier data is left out, because it can be many times as large.

**Considered**

- _A library for ZIP files:_ browsers compress on their own, so the format takes about a hundred lines. Less risk than a
  dependency in the one feature that has to work when nothing else does.
- _Deleting earlier data after some time:_ the user would lose it without knowing. Only copies made by updates are limited: the newest
  five stay, and everything younger than 30 days.
- _Saving backups into a folder on a schedule:_ the best protection from a broken disk. Browsers ask for permission again after every
  start, and only some of them can do it. A reminder after a week comes first.

**Consequences.** Earlier data takes up space; Settings lists it and can delete it. Versions from before December 2026 cannot refuse newer
data and cannot restore archives, so nobody should go back to them. Older backups, which were JSON files, stay readable. One backup per
data version is in `src/data/earlier-versions`, and tests restore and upgrade each of them.
