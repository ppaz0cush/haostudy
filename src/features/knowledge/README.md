# knowledge

Concepts: the table, the side panel, the full page, and everything for creating and connecting them.

| Looking for                       | File                                                                   |
| --------------------------------- | ---------------------------------------------------------------------- |
| Table columns, grouping, defaults | `concept-table.tsx`                                                    |
| Filters                           | `ConceptFilters.tsx`                                                   |
| Changes, bulk edits, context menu | `concept-actions.ts`                                                   |
| Side panel, full page             | `ConceptPanel.tsx`, `ConceptPage.tsx`                                  |
| What both show of a concept       | `concept-sections.ts`                                                  |
| Quick creation with suggestions   | `ConceptQuickAdd.tsx` (also used by boards)                            |
| “Mentioned in”                    | `MentionedIn` in `documents`; in the side panel, a tab of its own      |
| Connections                       | `ConnectionList.tsx`, `ConnectionPicker.tsx`, `connection-actions.tsx` |
| Created and modified, editable    | `record-dates.tsx` (also used by questions and boards)                 |
| Wording and colors of properties  | `labels.ts`                                                            |

- `ConceptQuickAdd` prevents accidental duplicates: an existing concept with the same name is preselected.
- `new-concept.tsx` remembers the concept that was just created until its document has appeared, which then takes the keyboard.
- “Mentioned in” is not in `concept-sections.ts`: it is not in memory, and there is no tab for it when nothing mentions the concept.
- `openNewQuestion` lives here and not in `questions`, because concepts and boards create questions, too.
- `ConceptTable` takes a `topicId` when it is part of a topic page, and a `subpage` on a page in Knowledge (`features/subpages`).

Spec: `openspec/specs/knowledge`. Tests: `tests/e2e/knowledge.spec.ts`.
