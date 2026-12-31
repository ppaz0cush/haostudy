# search

The filters of Ctrl+K, and the templates in which the user saves them. The window itself, and what it lists, is `app/command-palette`.

- `SearchFilters` has the buttons for type, board, topic, page and "Titles only". Their choice is in a store that lives as long as the window is open
  (`SearchFilterStore`). What a filter means is `domain/queries/search-filter.ts` for titles and `server/search/narrowing.ts` for texts, and
  `server/search/narrowing.test.ts` compares both.
- `SearchTemplates` shows the saved filters as chips. They stand above the filters, so that a chip stays where it is when it is clicked and buttons appear.
- `template-actions.tsx` is what can be done with a template, the same for the chips and for `SearchTemplateSettings`, the section in the settings.
- `filter-words.ts` says in words what a filter asks for. **What was deleted is still named** ("Deleted topic") and still counts: without it, a template would
  find more than it promises, or everything.
- **Every template is a setting of its own** (`src/contract/search-templates.ts`, `src/data/search-templates.ts`), and so is the one that a workspace begins with. In one list, the last
  computer that writes would remove what another one has added. A template that this version does not understand stays stored, and is not shown.

Spec: `openspec/specs/workspace/spec.md`, "Filters of the search" and "Search templates". Tests: `src/app/command-palette/CommandPalette.test.tsx`, `src/data/search-templates.test.ts`,
`tests/e2e/search-filters.spec.ts`.
