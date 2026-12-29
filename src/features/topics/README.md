# topics

Topics group concepts, questions and boards. An item may have several, or none.

- `TopicTags` shows colored labels, `TopicFilter` filters a table: with, without, none at all or any topic (`shared/ui/LinkFilter`).
- `openTopicPicker` chooses topics. In the same list they are created, renamed, recolored and deleted (`TopicEditor.tsx`).
- `topicDefaultEntry` is the entry in the menu of a column that sets the topics of new records (`data/new-records.ts`).
- `topicMenu` is the context menu of a topic, used by the topic's page.
- Changes go through `topicActions`. Colors that are tried right after each other are one step to undo. `features/settings/TopicSettings.tsx` also edits descriptions and the order; a topic's page is
  `features/revision/TopicPage.tsx`.
- Deleting a topic never deletes what was filed under it (`domain/operations/topics.ts`).

Spec: `openspec/specs/knowledge`. Tests: `tests/e2e/knowledge.spec.ts`, `tests/e2e/settings.spec.ts`.
