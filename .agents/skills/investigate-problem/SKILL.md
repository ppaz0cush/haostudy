---
name: investigate-problem
description: Find out why HaoStudy does not start, shows an error, loses or misses something, or is slow, without risking the user's data. Use for every report of a problem before changing code or data.
---

# Investigate a problem

[docs/maintenance.md](../../../docs/maintenance.md) has all commands and what to do for each message. This is the order.

1. **Ask what the user did and saw,** the exact words of the message, and when. Is it the app on this computer or the published one?
2. **Look, change nothing.** `npm run --silent tool -- health --json`, then `integrity`, `migrations` and `stats` as needed. They work
   while the app runs. For the published app: `health --from https://<address>`, and [release](../release/SKILL.md) for its logs.
3. **Data in danger?** Damage, missing files, or a database that seems empty: stop here. Copy the whole data folder with the app stopped, and then
   try `npm run tool -- backup`, which refuses a damaged database. Follow the section for it in the document. Restoring is the skill
   `back-up-and-restore`.
4. **Reproduce it without the user's data:** `PORT=5191 npm run dev` with the demo content. If it only happens with the real data, take a backup into an empty
   folder: `npm run tool -- restore <backup> --data <empty folder>`, then `npm start -- --data <that folder> --port 5190`. Delete the folder at
   the end.
5. **Narrow it down.** Console of the browser, `/api/v1/health`, `errors.log` in the folder of the data (the terminal, with `npm run dev`), and the header `X-Request-Id` of a failed request.
   `/settings/developer` simulates failed saves. `git log` since the version that worked; `npm run tool -- compare` when data is different.
6. **Prove the cause** with a test that fails, then fix it ([testing](../../../docs/testing.md)). Is the same mistake possible elsewhere?
7. **Data that a fault has changed** is corrected only when the user agrees, after a backup, and by a migration or in the app.
8. **Tell the user** in plain words what happened, whether anything was lost, and what is different now. A message that did not help you belongs
   into the code: improve it.
