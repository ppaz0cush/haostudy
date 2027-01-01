# features

One folder per capability. Each has a README; read that one before changing the feature. What each is for: `head -3 src/features/*/README.md`.

Which feature may import which is defined and enforced in `.dependency-cruiser.cjs`; `npm run boundaries:map`
draws the actual graph. Prefer a link (`src/navigation`) over an import. When one feature has to _show_ part
of another, export that component from its `index.ts` and add the dependency there.

## Inside a feature

- `index.ts` is what other features may use; `pages.ts` is what the router loads. Everything else is private.
- `*-actions.ts` holds changes made from the interface, with their wording and undo, and the menus that
  offer them. What can be done at two places is an action. A component that is the only place for a change may
  call `transact` itself, as `settings/ConnectionSettings.tsx` does, but always with an operation of the domain.
- `use-*.ts` holds view logic, `*.tsx` with a capital letter a component, `labels.ts` wording and colors.

## What is plugged in

In Tech and Life, these are added and taken away without touching anything else ([why](../../docs/redesign/model.md#adding-things-later)). Each entry is a file or folder of its own, and one line in a list. The comments of its type say what it has to do
and what it can rely on.

| To add …                           | Type                                               | The list                                      | Read in                                            |
| ---------------------------------- | -------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- |
| a kind of drawing                  | `DrawingKind` in `drawings/engine.ts`              | `DRAWING_KINDS` in `drawings/engines.ts`      | `loadEngine` there; `OFFERED_DRAWINGS` for menus   |
| a block of a page                  | `PageBlock` in `documents/page-blocks.ts`          | `PAGE_BLOCKS` in `src/app/plugged-in.ts`      | `documents/PluggedBlock.tsx`, and “/” for its name |
| a way to show a table view         | `LayoutKind` in `tables/layouts.ts`                | `LAYOUTS` there                               | `layoutOf` there                                   |
| an action on a table view          | `TableAction` in `tables/table-actions.ts`         | `TABLE_ACTIONS` in `src/app/plugged-in.ts`    | `tables/TableViewActions.tsx`                       |
| an entry of “+ New”                | `NewEntry` in `concepts/new-entries.ts`            | `NEW_ENTRIES` in `src/app/plugged-in.ts`      | `tables/NewButton.tsx`                             |
| a section on the page of a concept | `ConceptSection` in `concepts/concept-sections.ts` | `CONCEPT_SECTIONS` in `src/app/plugged-in.ts` | `concepts/ConceptSections.tsx`                     |
| what a field can hold              | `FieldKind` in `fields/field-kinds.ts`             | `FIELD_KINDS` there                           | `fieldKindOf` there                                |

Where others than the reader have entries, the list is in `src/app/plugged-in.ts`, because only the app knows both. `createRegistry` (`shared/lib/registry.ts`) makes such a list, and leaves out what an entry does not want in a workspace
(`spaces`). A block also needs its name and properties in `BLOCK_KINDS` (`src/domain/document/vocabulary.ts`), because the server has to know what is stored.

## Examples

| To build …                             | Look at                                                           |
| -------------------------------------- | ----------------------------------------------------------------- |
| a table with filters and saved views   | `knowledge`: `ConceptTable.tsx`, `concept-table.tsx`              |
| the smallest one                       | `boards`: `BoardsPage.tsx`, `board-table.tsx`                     |
| a page and a side panel for one record | `knowledge`: `ConceptPage.tsx`, `ConceptPanel.tsx`                |
| a long text on its page                | `reading`: `ReadingPage.tsx`, which `knowledge` fills             |
| a canvas                               | `exploration`, which is smaller than `boards`                     |
| a list that comes from the server      | `history/VersionBrowser.tsx`; a long one: `history/TrashPage.tsx` |
| a popover with a field                 | `openNewBoard` in `boards/board-actions.tsx`                      |
| a dialog                               | `account/NewKeyDialog.tsx`                                        |
| something the browser remembers        | `revision/practice-options.ts`                                    |
| a section of a concept                 | `knowledge/concept-sections.ts`: on its page, and as a tab beside |
| a command for everywhere, a shortcut   | `app/shell/commands.ts`, `shared/shortcuts/registry.ts`           |

What is expected of everything new: [docs/ux.md](../../docs/ux.md#what-everything-new-has).

## What no check reminds you of

`npm run check` names most places that have to follow a change. These it does not know:

- **A new action** belongs into every menu in which it makes sense. The same concept can do different things in different places, so nothing knows all of them:

  | Shown for                                                          | Written in                                             |
  | ------------------------------------------------------------------ | ------------------------------------------------------ |
  | A concept in the table and on its page                             | `conceptMenu` in `knowledge/concept-actions.ts`        |
  | Several concepts, questions or boards that are selected in a table | `renderBulkActions` of that table                      |
  | A concept on a board, one or several                               | `nodeMenu`, `selectionMenu` in `boards/board-menus.ts` |
  | A concept or question while exploring                              | `exploration/exploration-menus.ts`                     |
  | A question                                                         | `questionMenu` in `questions/question-actions.ts`      |
  | A connection, everywhere                                           | `connectionMenu` in `knowledge/connection-actions.tsx` |
  | A board, in the list and on the board                              | `boardMenu` in `boards/board-actions.tsx`              |
  | A topic, on its page                                               | `topicMenu` in `topics/topic-menu.ts`                  |
  | A page of the user, in the sidebar too                             | `subpageMenu` in `subpages/subpage-menu.ts`            |
  | A template, in the settings, on its page and in the Wiki's sidebar | `templateMenu` in `templates/template-actions.tsx`     |
  | A heading in the outline                                           | `sectionMenu` in `reading/section-actions.ts`          |
  | A layer of a diagram                                               | `layerMenu` in `reading/diagram-actions.tsx`           |

  The side panel has no menu of its own. `navigation/link-entries.ts` has the entries about links. Two menus only have what belongs to their place: that of a suggestion (`suggestionMenu`), and that of the fundamentals of a topic.

- **A new property** needs the filter for programs (`server/concepts/concepts.ts`), what new records begin with (`src/data/new-records.ts`), and its name wherever a record is copied, such as `duplicate` in `boards/board-actions.tsx`. When it is a text: the words that are looked for beside the
  table (`wordsOf` in `src/domain/queries/concept-filter.ts`), a condition that is still empty (`isActive` in `src/domain/queries/conditions.ts`), and the search ([server](../../server/README.md#where-a-change-goes)). The only text that can be changed in a table until now is the note of a
  question (`questions/question-table.tsx`). How it is stored: [docs/database.md](../../docs/database.md#what-has-to-be-true-after-a-change).
- **A workspace** has every feature unless something says otherwise. Whatever is about questions, practice or revision asks `HAS_QUESTIONS`, and what the Wiki has no use for asks `IS_WIKI` (`shared/config/space.ts`). Look at it in all three. Tech and Life (`IS_NEW`) have features of their own for what is in them.
- **The first page of a feature** does not open without a connection as long as it is not in `preloadFeatures` (`app/startup.ts`).
- **What only the server knows** is a method of `DataGateway` (`src/data/gateway/types.ts`), also in `simulated.ts`: then its failures can be tried in the developer settings.
- **A feature that is taken away** leaves its preferences behind, its lines in `.dependency-cruiser.cjs`, and what documents, specs and scenarios say about it.
