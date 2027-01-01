# mock-data

Invented content, for looking around and for tests. Nothing of it is loaded before somebody asks for it.

`example` has a workspace for Tech and one for Life. An empty table offers them (`features/tables/AddExampleContent.tsx`), and `generateExample(space)` makes all records, pages and drawings, always the same
ones except for the dates.

| To change …                            | Look at                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| concepts, their pages and topics       | `tech/*.yaml` and `life.yaml`; what an entry can have: `ExampleConcept` in `content.ts` |
| lines                                  | `lines` in the same files, read by `parseRelations` in `relations.ts`                   |
| drawings, which pages show by their id | `drawings.ts`                                                                           |
| folders, table views, fields           | `folders.ts`                                                                            |
