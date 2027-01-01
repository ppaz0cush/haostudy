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

## Who does what

Everybody removes what is only for the old workspaces in the folders that he owns, and the switches there (`IS_NEW`, `isNewSpace`, `HAS_BOARDS`, `HAS_QUESTIONS`, `IS_WIKI`, words that differ by workspace). `IS_PRACTICED` stays: Life has no
practice. Tests of what is removed go with it.

**First, all at the same time.** `src/domain`, `src/data`, `src/contract` and `server/migrations` are only added to, never cleaned: everybody still needs them to compile.

| Package         | Owns                                                                                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F** Front end | `src/app`, `src/navigation`, `src/shared`, all of `src/features` that is not named below, `e2e` or the scenarios                                                                                                                            |
| **A** Tables    | `features/{tables,fields,topics}`, the sidebar's folders; defaults for new concepts, dates by hand, order of choices                                                                                                                        |
| **B** Pages     | `features/{concepts,documents,history,reading}`; old versions of a page with its drawings (and their step on the server)                                                                                                                    |
| **C** Drawings  | `features/{drawings,graph-canvas,practice,notes}`, `server/drawings`, `server/uses`; what an AI reads of a graph, a mindmap, a free drawing and their notes                                                                                 |
| **V** Server    | `server` except `ai`, `migrations` and what C has; `docs/api.md`                                                                                                                                                                            |
| **E** AI        | `server/ai`, and services that only its new tools need; `docs/ai.md`                                                                                                                                                                        |
| **T** Tools     | `tools`, `src/mock-data` except `example`, `package.json`, `.github`, `docs/{backup,maintenance,deployment,deployment-setup}.md`                                                                                                             |

Where two touch: whoever needs a file of an old folder that the other deletes moves it into his own folder first, commits, and tells the coordinator. F deletes an old feature only when nothing imports it any more. V deletes an old service
when E has removed the tools that used it: E does that first of all.

**Then K, the core:** `src/domain`, `src/data`, `src/contract`, `server/{records,shared,workspaces,history,activity,search}` as far as the old kinds are in them, one clean migration instead of 0001 to 0022, the types `Space` and `EntityKind`.

**At last G and Z:** documents, specs and skills say what is true now, and `npm run check` and the scenarios are green again, because GitHub publishes nothing otherwise: tests of old behavior go, the others are adapted, and no new ones are written.

## Rules

Those of [design.md](design.md#rules-for-everybody) and "No tests for now" there, and:

- **Only Tech and Life have to work.** Nothing has to be preserved for the old workspaces, and no old data has to be readable. That is no permission to lose anything in Tech and Life.
- **Nobody touches his real data, the website, Cloudflare or GitHub**, except the agent who exports and the coordinator. No push.
- Delete, do not comment out, and do not leave an empty shell. When something looks unused but you are not sure that it is old, ask.
- After a large removal, look with `git grep` for its words: routes, labels, CSS, shortcuts, commands, icons, documents.
- Do not change how things look where it is not needed: the user will change the UI himself after this.
