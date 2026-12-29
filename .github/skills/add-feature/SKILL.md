---
name: add-feature
description: Add a capability to HaoStudy, from a new property, action or section to a new page or feature module, or take one away. Use to find the right places and not to miss any.
---

# Add a feature

Start from the user's goal, and check `docs/BACKLOG.md` and the spec for earlier thoughts.

Whatever a compiler or a test asks for is not in the lists below, except where it helps to know the order. **What is listed is what nobody will
remind you of.** Paths are relative to `src/features`, and `concept-…` stands for `question-…` in `questions` as well.

## A new property of a concept, question or board

Follow `change-data-model` first. Then, each step is usable by itself:

1. Fixed values: a list of `Choice` in `knowledge/labels.ts`. Menus, filter, sorting and groups all take it (`shared/ui/choices.ts`).
   A name to be typed once and chosen again later: `OptionPicker` with `onCreate`, as in `topics/TopicPicker.tsx`. A longer text: `openNoteEditor`
   in `questions/QuestionNote.tsx`.
2. Changing it, with undo, for one and for many: `choose…` in `concept-actions.ts`, and an entry in the menu there.
3. The row on the page and in the side panel: `ConceptProperties.tsx`.
4. The column with `render`, `edit` and `compare`, and the group: `concept-table.tsx`. Hide it at first if not everybody needs it.
5. A key for the active row (`rowKeys`) and a button for several rows (`renderBulkActions`): `ConceptTable.tsx`, for frequent changes only.
6. The filter: its type, empty value **and condition** in `domain/queries/concept-filter.ts`, the control in `ConceptFilters.tsx` (`ChoiceFilter`),
   and the saved views (last part of `change-data-model`). Programs filter on their own: `server/concepts/concepts.ts`.
7. What new ones begin with: `defaultEntry` in the column, and `src/data/new-records.ts`. Whatever copies a record names its properties one by one, such as
   `duplicate` in `boards/board-actions.tsx`.

`priority` is the example to follow: `git log --stat --grep 'boards have a priority'` shows every file, also for boards, where some have other names.

## A new action

1. Domain operation in `src/domain/operations` with a unit test, unless one fits.
2. `…-actions.ts` of the feature: the wording, and Undo in a toast if something disappears.
3. The menus. Nothing knows all of them, because the same concept can do different things in different places:

   | Shown for                              | Written in                                             |
   | -------------------------------------- | ------------------------------------------------------ |
   | A concept in the table and on its page | `conceptMenu` in `knowledge/concept-actions.ts`        |
   | A concept on a board, one or several   | `nodeMenu`, `selectionMenu` in `boards/board-menus.ts` |
   | A concept or question while exploring  | `exploration/exploration-menus.ts`                     |
   | A question                             | `questionMenu` in `questions/question-actions.ts`      |
   | A connection, everywhere               | `connectionMenu` in `knowledge/connection-actions.tsx` |
   | A board, in the list and on the board  | `boardMenu` in `boards/board-actions.tsx`              |
   | A topic, on its page                   | `topicMenu` in `topics/topic-menu.ts`                  |
   | A page of the user, in the sidebar too | `subpageMenu` in `subpages/subpage-menu.ts`            |

   The side panel has no menu of its own. `navigation/link-entries.ts` has the entries about links.

4. A shortcut, for frequent actions only: first in `shared/shortcuts/registry.ts`, which adds it to the help. A test fails until something
   uses it: `rowKeys` for tables, `use-board-shortcuts.ts` for boards, `useShortcut` elsewhere. Show it in the menu (`shortcut`).
5. Something that can be done from everywhere, without a selected record, is a line in `app/shell/commands.ts`. That adds it to Ctrl+K and binds its shortcut.

## A new section of a concept or question

An entry in `knowledge/concept-sections.ts` shows it on the page and as a tab in the side panel. The parts of a question are in
`QuestionSections` in `questions/QuestionPanel.tsx`. What is not in memory is loaded with `useLoaded` and shown with `Loading` and `LoadProblem`.

## A new page in an existing feature

1. URL builder in `navigation/routes.ts`, export in the feature's `pages.ts`, route in `app/router.tsx`. The first page of a feature
   also needs a line in `preloadFeatures` in `app/startup.ts`, or it does not open without a connection.
2. If the user can go there from everywhere: an entry in `app/shell/pages.ts`. Sidebar, command palette and shortcut follow from it.

A new page in the settings needs only a name in `SettingsSection` (`navigation/routes.ts`). The compiler asks for the rest.

## A new setting, or something the browser remembers

- What the user chooses is a preference: `shared/preferences/index.ts`, and a row in `settings/AppearanceSettings.tsx`.
- How a page was left is view state: `createPersistedStore` in the feature. The rules are in `docs/architecture.md`, "View state".

## Something that only the server knows

1. A route in `server`, if none fits ("Where a change goes" in `server/README.md`).
2. What app and server exchange, as a type in `src/contract`.
3. Method in `DataGateway` (`src/data/gateway/types.ts`), written in `src/data/server/gateway.ts` and passed on by `simulated.ts`,
   so that failures can be tried in the developer settings. A function for features in `src/data`, exported in `index.ts`.
4. The screen says what does not work without a connection, and everything else goes on.

## A new feature module

1. Create it only for a separate capability with its own screens or its own data. Otherwise extend an existing one.
2. Folder in `src/features` with `README.md`, `index.ts` (for other features), `pages.ts` (for the router).
3. Add it to `FEATURE_DEPENDENCIES` in `.dependency-cruiser.cjs`. Fewer dependencies are better; prefer links.
4. New spec in `openspec/specs/<capability>/spec.md`, new file in `tests/e2e`.

## Taking a feature away

Delete its folder and its builder in `navigation/routes.ts`. `npm run check` then names every link, unused export and shortcut that is left.
Look yourself for its preferences, its lines in `.dependency-cruiser.cjs`, and what the documentation, the spec and `tests/e2e` say about it.

## Always

- AIs can do it, too: `server/ai/README.md`, "Adding something". Tests name what was forgotten.
- Copy the structure of the closest existing feature. `knowledge` is the reference for tables, `boards` for canvases.
- Empty, loading and error states, both themes, keyboard use, and a narrow window with the side panel open.
- Finish with `verify-app`, then update the spec, the README and `docs/STATUS.md` (when several agents work, only the one who merges does the last).
