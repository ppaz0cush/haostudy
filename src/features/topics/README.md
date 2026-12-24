# topics

Topics group concepts, questions and boards. An item may have several, or none.

- `TopicTags` shows colored labels, `openTopicPicker` chooses or creates topics, `TopicFilter` filters a table.
- Topics are managed in `features/settings/TopicSettings.tsx`; a topic's page is `features/revision/TopicPage.tsx`.
- Deleting a topic never deletes what was filed under it (`domain/operations/topics.ts`).
