---
name: change-data-model
description: Change what HaoStudy stores - new or renamed fields, new kinds of records, changed meaning. Use for every change to src/domain/entities, because existing data and old backups must keep working.
---

# Change the data model

The user has years of data in the old shape. Nothing of it may get lost, every backup that was ever made has to open, and the version before has to understand what the new one stores, because
the website must be able to go back at any time.

All of `docs/database.md` is about this. Decide first with "What is stored only grows", then make sure that "What has to be true after a change" is true. Programs, the search and AIs:
`server/README.md`, "Where a change goes". Take a change back that the user has used already: `docs/maintenance.md`, "Going back when an update was bad".
