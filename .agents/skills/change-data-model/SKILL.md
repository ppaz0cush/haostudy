---
name: change-data-model
description: Change what HaoStudy stores - new or renamed fields, new kinds of records, changed meaning. Use for every change to src/domain/entities, because existing data and old backups must keep working.
---

# Change the data model

The user has years of data in the old shape. Reading it must never fail or lose anything.

1. **Type.** Change the entity in `src/domain/entities`. Give the field a value that means "not set" instead of making it optional.
2. **Schema.** Change `src/data/schemas.ts`. The compiler reports when both do not agree.
3. **Migration.** Append an entry to `MIGRATIONS` in `src/data/migrations.ts` with the next version. It receives a record in the old
   shape and returns the new one. The same function upgrades IndexedDB and old backup files.
   - Never change or remove an existing migration.
   - Treat the input as unknown: a field may be missing.
   - Removing a field: keep it for one version and stop using it, unless it is certainly worthless.
4. **Creation.** Set the default in the `create…` operation.
5. **Test.** Extend `src/data/workspace.test.ts` with a record in the old shape that is opened and restored from a backup.
6. **Demo content.** Adjust `src/mock-data/generate.ts` if the field should be visible there.
7. **Documentation.** `docs/domain.md` when a rule changes.

A **new kind of record** additionally needs: `COLLECTION_NAMES` and `Collections` in `src/domain/transaction.ts`, its schema, and a
check in `domain/queries/integrity.ts` if it refers to other records. Its table is created by `newTables` in the migration; never
change `INITIAL_TABLES`.

**Content that is loaded on demand** (like documents and drawings) goes into `CONTENT_TABLES` in `src/data/gateway/types.ts` instead.
Casts hide some places from the compiler, so follow `drawings` through `src/data`: snapshot, backup, migrations, merge, tab-sync,
cleanup.

Saved filters are data as well. A new filter property needs its empty value and a migration of `savedViews` that adds it. The tables
would fill it in, but restoring a backup refuses views that lack a property.

Before finishing, download a backup from a build of the previous commit and restore it in the new one.
