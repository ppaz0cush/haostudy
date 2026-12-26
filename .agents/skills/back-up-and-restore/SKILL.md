---
name: back-up-and-restore
description: Make, check or restore a backup of the user's HaoStudy data, copy it somewhere else every day, move to another computer, or bring back data that is lost. Use whenever the user's data has to be saved or brought back.
---

# Back up and restore

Read [docs/backup.md](../../../docs/backup.md) first. It has every command. The backup contains everything the user knows: never print its content, never
put it into the repository or to a place that others can read, and delete copies that you made for looking.

**Make one:** `npm run tool -- backup`. The app may be running. Exit code 0 and a name without `-with-problems` mean that it was restored on trial
and is complete. Otherwise say what is missing, keep the file, and find out why with `npm run tool -- integrity`.

**Before anything risky** with the user's data, such as an update that you doubt, SQL by hand or moving: make one, `verify` it, and note its path.
For an update, do so before the new code is there: with a migration that waits, the command refuses until the app was started once.

**After a bad update,** do not restore first: what was written since would be missing.
[Going back when an update was bad](../../../docs/maintenance.md#going-back-when-an-update-was-bad) keeps it.

**Restore:**

1. Ask what should come back: everything, or one thing that is gone. For one thing, the history and the trash in the app are quicker and lose
   nothing that was written since.
2. `npm run tool -- verify <backup>`, then `npm run tool -- compare ~/.haostudy <backup>`. Tell the user what would be missing afterwards, and
   wait for the answer.
3. Try it in a new folder: `npm run tool -- restore <backup> --data <empty folder>`, then `npm start -- --data <that folder> --port 5190`.
4. The user stops the app. `npm run tool -- restore <backup>`, then `npm start`.
5. Tell the user where the earlier data is now (`replaced`), and do not delete it.

**Only one text out of a backup:** open its page in the archive (`concepts`, `documents`), and add it with the skill `work-with-knowledge`.

**Every day:** the app does it by itself while it runs. The copy in a [second folder](../../../docs/backup.md#a-second-folder) is chosen by the user in the
app, because it needs his permission. `verify` what arrived there, and write into `docs/STATUS.md` that it is on.

**Published app:** backup with a key as in the document. Restoring there with history is in the skill `release`.
