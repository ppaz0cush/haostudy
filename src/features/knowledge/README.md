# knowledge

Concepts, which are called wikis in the [Wiki](../../../docs/decisions/0022-wiki-and-diagrams.md): the table, the side panel, the full page, and everything for creating and connecting them. Templates have their page here as well, because it looks the same.

| Looking for                                                 | File                                                                   |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Table columns, grouping, defaults                           | `concept-table.tsx`                                                    |
| Filters                                                     | `ConceptFilters.tsx`                                                   |
| Changes, bulk edits, context menu                           | `concept-actions.ts`                                                   |
| Side panel, full page                                       | `ConceptPanel.tsx`, `ConceptPage.tsx`                                  |
| What both show of a concept                                 | `concept-sections.ts`                                                  |
| Quick creation with suggestions                             | `ConceptQuickAdd.tsx` (also used by boards)                            |
| A new one, blank or from a template                         | `new-concept.tsx`                                                      |
| Page of a template, and the list in the sidebar of the Wiki | `TemplatePage.tsx`, `TemplateLinks.tsx`                                |
| Head of a wiki, address of a tag                            | `WikiHeading.tsx`, `WikiTag.tsx`                                       |
| “Mentioned in”                                              | `MentionedIn` in `documents`; in the side panel, a tab of its own      |
| Connections                                                 | `ConnectionList.tsx`, `ConnectionPicker.tsx`, `connection-actions.tsx` |
| Created and modified, editable                              | `record-dates.tsx` (also used by questions and boards)                 |
| Wording and colors of properties                            | `labels.ts`                                                            |

- `ConceptQuickAdd` prevents accidental duplicates: an existing concept with the same name is preselected.
- `ConceptPage.tsx` and `TemplatePage.tsx` only say what stands around the text. How it is read and written, with its outline and diagrams, is `features/reading`.
- A concept in the Wiki has no status, priority, connections or boards to show (`IS_WIKI` in `src/shared/config/space.ts`), and always opens on its page (`usePeek` in `src/navigation/peek.ts`).
- `new-concept.tsx` remembers the concept that was just created until its document has appeared, which then takes the keyboard.
- “Mentioned in” is not in `concept-sections.ts`: it is not in memory, and there is no tab for it when nothing mentions the concept.
- `openNewQuestion` lives here and not in `questions`, because concepts and boards create questions, too.
- `ConceptTable` takes a `topicId` when it is part of a topic page, and a `subpage` on a page in Knowledge (`features/subpages`).

Spec: `openspec/specs/knowledge`. For the Wiki: `openspec/specs/wiki`. Tests: `tests/e2e/knowledge.spec.ts`, `tests/e2e/wiki.spec.ts`.
