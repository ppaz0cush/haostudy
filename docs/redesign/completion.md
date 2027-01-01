# Completing the redesign

What the user has ordered on 2027-01-01 at 17:42, in his words: "start completing this project, remove old things / things not used like 'main' etc., still skip tests but make this a complete project I will use daily. Export my
old data into an HTML file, then delete the old DB or anything. UI will still be changed a lot, so don't need to test anything."

[The model](model.md) decides what the app is. [The design](design.md) says how it is built; where it talks about a way back to the old workspaces, this page replaces it. What is untested or missing: [open.md](open.md).

## What the app is when this is finished

- **Two workspaces, Tech and Life, and Render.** Nothing of Main, Draft and the Wiki is left: no code, no table, no route, no word, no document that describes them as if they were there.
- **No way for old data into the new app.** What he has written is exported as an HTML file by another agent, and he copies by hand what he wants. Old backups, old snapshots and old versions of the data format are not read any more. The
  rule in `AGENTS.md` that every backup ever made still opens starts anew with this version: backups made from now on must open for good.
- **A new, empty database** with one clean schema. The website gets it when he says that it is to be published, and the old one is deleted after that, by the coordinator only.
- It can be changed every week: what is plugged in stays in registries, no file is there "for later", no switch for something that exists only once.

## What he has decided about single features

| Feature                                                                   | Decision                                                                                                   |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Old example content (not `src/mock-data/example`, which stays)            | Remove                                                                                                     |
| The app on his own computer, with Windows starters, updates, daily backup | Remove. A plain way to build the app and run it with a folder of data stays, for showing him something     |
| AI sees his screen (`get_screen`, `navigate`, `open-tab`)                 | Remove                                                                                                     |
| Search templates, "Developer" in the settings                             | Remove                                                                                                     |
| Defaults for new records; correcting Created and Modified by hand         | **Keep**: only the old tables have them, so the new ones get them                                          |
| Exploration                                                               | **Keep**, for Tech and Life: reached from the menu of a concept and with Ctrl+K, with lines, no old boards |
| Undo of everything an AI did, Render                                      | Keep                                                                                                       |
| Readable backup (pages for reading in a backup)                           | Leave alone for now. It only has to compile, and no text may be missing in a backup                        |
| Table views as cards, a table view as a block on a page                   | Do not build. What is only prepared for them goes                                                          |

## What was decided about the technology

- **Tech is at the root:** it takes the place that Main had: `/api`, the status `current`, what an AI or a program means when it names no workspace. Addresses in the browser always have `/tech` or `/life`. `/`, `/main`, `/wiki` and what is below them lead to Tech, `/draft` to Life, without looking for the record.
- **Diagrams with layers beside a text** and the notes of their boxes, as the Wiki had them, go, with everything that reads them. `ReadingPage`, its outline and "Only this section" stay.
- **What only Main did is moved, not deleted:** looking for changes of others (`startup.ts`), the reminder to download a backup, settings in a backup. `SPACE === 'main'` is a question each time. The reminder is his only safety net: Tech and Life have it.
- **The data version goes on with 22** and is never counted anew. What the browser still has from before is not read as data: unsaved changes of an earlier version are offered once as a download, then they can be thrown away. Stored values of before (`last-backup` and the like) get new keys.
- **One clean migration with a new name,** and a new `preview_database_id` in `wrangler.jsonc`, so that every development folder starts empty instead of breaking.
- **At publishing,** only the password, the pages of Render and their rows in `files` are taken over. He signs in and connects his AIs again.

## Who does what

**At the same time, from the beginning:**

| Package         | Does                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R** The cut   | Deletes everything old in `src/app`, `src/features`, `src/navigation`, `src/shared`, `src/domain`, `src/data`, `src/contract`, `server` and the old tools for AIs, until only Tech, Life and Render are left and it compiles. Hands that over as early as possible. Then the clean migration and what is left in the core. Owns the files at the root of the repository |
| **E** AI        | `server/ai` (new tools, `instructions.ts`), `server/{concepts,topics,connections,records}`, services for fields, folders, table views and results, `docs/ai.md`                                                                                                                                                                                                         |
| **A** Tables    | `features/{tables,fields,topics}`: defaults for new concepts, dates by hand, order of choices, and more                                                                                                                                                                                                                                                                 |
| **B** Pages     | `features/{concepts,documents,history,reading}`, `server/documents`, `server/history/restoring`: old versions of a page with their drawings, and more                                                                                                                                                                                                                   |
| **C** Drawings  | `features/{drawings,graph-canvas,practice,notes,exploration}`, `server/drawings`, `server/uses`: reading drawings as an AI, exploration with lines, and more                                                                                                                                                                                                            |
| **T** Tools     | `tools`, `package.json`, `.github`, `docs/{backup,maintenance,deployment,deployment-setup}.md`: without the app on his own computer, and ready for a new database                                                                                                                                                                                                       |

**Until the cut is merged, A, B, C and E only add and repair.** They delete nothing old and leave the switches (`IS_NEW` …) alone; what they take from an old folder, they copy. R changes as little as possible in their folders: only what is needed to compile. After that, each of them merges the
cut and cleans his own folders.

**After the cut:** **F** looks through app, settings, commands and words; **V** through the API for programs and its description.

**At last G and Z:** documents, specs and skills say what is true now; `npm run check` and the scenarios are green again, because GitHub publishes nothing otherwise: tests of old behavior go, the others are adapted, and no new ones are written. By hand, once, on the final database: backup and restore in both workspaces, trash, two
tabs, without a connection and then a reload.

`open.md` is kept by the coordinator: what is open goes into your report.

## Rules

Those of [design.md](design.md#rules-for-everybody) and "No tests for now" there, and:

- **Only Tech and Life have to work.** Nothing has to be preserved for the old workspaces, and no old data has to be readable. That is no permission to lose anything in Tech and Life.
- **Nobody touches his real data, the website, Cloudflare or GitHub**, except the agent who exports and the coordinator. No push.
- Delete, do not comment out, and do not leave an empty shell. When something looks unused but you are not sure that it is old, ask.
- After a large removal, look with `git grep` for its words: routes, labels, CSS, shortcuts, commands, icons, documents.
- Do not change how things look where it is not needed: the user will change the UI himself after this.
