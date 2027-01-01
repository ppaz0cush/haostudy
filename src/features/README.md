# features

One folder per capability. Each has a README; read that one before changing the feature. What each is for: `head -3 src/features/*/README.md`.

Which feature may import which is defined and enforced in `.dependency-cruiser.cjs`; `npm run boundaries:map`
draws the actual graph. Prefer a link (`src/navigation`) over an import. When one feature has to _show_ part
of another, export that component from its `index.ts` and add the dependency there.

## Inside a feature

- `index.ts` is what other features may use; `pages.ts` is what the router loads. Everything else is private. `reader.ts` is for showing something on the page for strangers: nothing behind it may reach the store, the router or an editor, and `npm run boundaries` looks
  after that. What a text or a drawing needs of its surroundings comes from a context or a property (`ReaderPartsContext`, `TextLinkContext`, `onOpen`), which the app fills in another way than that page.
- `*-actions.ts` holds changes made from the interface, with their wording and undo, and the menus that
  offer them. What can be done at two places is an action. A component that is the only place for a change may
  call `transact` itself, as `settings/ConnectionSettings.tsx` does, but always with an operation of the domain.
- `use-*.ts` holds view logic, `*.tsx` with a capital letter a component, `labels.ts` wording and colors.

## What is plugged in

These are added and taken away without touching anything else ([why](../../docs/model.md#adding-things-later)). Each entry is a file or folder of its own, and one line in a list. The comments of its type say what it has to do
and what it can rely on.

| To add …                           | Type                                               | The list                                      | Read in                                            |
| ---------------------------------- | -------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- |
| a kind of drawing                  | `DrawingKind` in `drawings/engine.ts`              | `DRAWING_KINDS` in `drawings/engines.ts`      | `loadEngine` there; `OFFERED_DRAWINGS` for menus   |
| a block of a page                  | `PageBlock` in `documents/page-blocks.ts`          | `PAGE_BLOCKS` in `src/app/plugged-in.ts`      | `documents/PluggedBlock.tsx`, and “/” for its name |
| an action on a table view          | `TableAction` in `tables/table-actions.ts`         | `TABLE_ACTIONS` in `src/app/plugged-in.ts`    | `tables/TableViewActions.tsx`                      |
| an entry of “+ New”                | `NewEntry` in `concepts/new-entries.ts`            | `NEW_ENTRIES` in `src/app/plugged-in.ts`      | `tables/NewButton.tsx`                             |
| a section on the page of a concept | `ConceptSection` in `concepts/concept-sections.ts` | `CONCEPT_SECTIONS` in `src/app/plugged-in.ts` | `concepts/ConceptSections.tsx`                     |
| what a field can hold              | `FieldKind` in `fields/field-kind.ts`              | `FIELD_KINDS` in `fields/field-kinds.ts`      | `fieldKindOf` there                                |

Where others than the reader have entries, the list is in `src/app/plugged-in.ts`, because only the app knows both. `createRegistry` (`shared/lib/registry.ts`) makes such a list, and leaves out what an entry does not want in a workspace
(`spaces`). A block also needs its name and properties in `BLOCK_KINDS` (`src/domain/document/vocabulary.ts`), because the server has to know what is stored.

## Examples

| To build …                             | Look at                                                           |
| -------------------------------------- | ----------------------------------------------------------------- |
| a table with filters                   | `tables`: `TableViewPane.tsx`, `tables/table/ConceptTable.tsx`    |
| a smaller one, without table views     | `render`: `PageList.tsx`, `page-columns.tsx`                      |
| a page and a side panel for one record | `concepts`: `ConceptPage.tsx`, `ConceptPanel.tsx`                 |
| a long text on its page                | `reading`: `ReadingPage.tsx`, which `concepts` fills              |
| a canvas                               | `exploration`, the smallest one                                   |
| a list that comes from the server      | `history/VersionBrowser.tsx`; a long one: `history/TrashPage.tsx` |
| a popover with a field                 | `concepts/ask-for-name.tsx`                                       |
| a dialog                               | `account/NewKeyDialog.tsx`                                        |
| something the browser remembers        | `tables/folder-memory.ts`                                         |
| a command for everywhere, a shortcut   | `app/shell/commands.ts`, `shared/shortcuts/registry.ts`           |

What is expected of everything new: [docs/ux.md](../../docs/ux.md#what-everything-new-has).

## What no check reminds you of

`npm run check` names most places that have to follow a change. These it does not know:

- **A new action** belongs into every menu in which it makes sense. The same concept can do different things in different places, so nothing knows all of them:

  | Shown for                                      | Written in                                                                           |
  | ---------------------------------------------- | ------------------------------------------------------------------------------------ |
  | A concept, in a table, on its page, everywhere | `conceptMenu` in `concepts/concept-actions.ts`                                       |
  | Several concepts that are selected in a table  | `TableViewPane.tsx` in `tables`                                                      |
  | A node of a knowledge graph, one or several    | `nodeMenu`, `selectionMenu` in `drawings/graph/menus.ts`                             |
  | A branch of a mindmap                          | `drawings/mindmap/map-menus.tsx`                                                     |
  | A concept while exploring                      | `exploration/exploration-menus.ts`                                                   |
  | A line, everywhere                             | `lineMenu` in `drawings/nodes/lines.tsx`                                             |
  | A folder, a table view                         | `folderMenu` in `tables/folder-actions.tsx`, `viewMenu` in `tables/view-actions.tsx` |
  | A field of the user                            | `fieldMenu` in `fields/field-editors.tsx`                                            |
  | A heading in the outline                       | `sectionMenu` in `reading/section-actions.ts`                                        |

  `navigation/link-entries.ts` has the entries about links.

- **A new fact about every concept** is best a field of the user, which needs no code. One that the app knows itself is a fact in `fields/facts.tsx`, a `TableField` in `src/domain/queries/table-fields.ts` for filters and sorting, and a line in `server/concepts/schema.ts` for programs. When it is a text, the
  search has to find it ([server](../../server/README.md#where-a-change-goes)). How it is stored: [docs/database.md](../../docs/database.md#what-has-to-be-true-after-a-change).
- **Both workspaces** have every feature. Only what is about practice and its results asks `IS_PRACTICED` (`shared/config/space.ts`). Look at it in both.
- **The first page of a feature** does not open without a connection as long as it is not in `preloadFeatures` (`app/startup.ts`).
- **What only the server knows** is a method of `DataGateway` (`src/data/gateway/types.ts`).
- **A feature that is taken away** leaves its preferences behind, its lines in `.dependency-cruiser.cjs`, and what documents, specs, scenarios and the page "How it works" say about it.
