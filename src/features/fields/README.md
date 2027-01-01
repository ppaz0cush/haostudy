# fields

How the facts about a concept look and how they are changed: the same in a table, on a card, on the page of a concept and in the settings. So it is below `tables` and `concepts`, and knows neither.

- **What a field holds** (choices, text, number, date) is a `FieldKind`: a file of its own here and one line in `FIELD_KINDS` (`field-kinds.ts`). Everybody asks `fieldKindOf`, so nothing else names one.

Package A adds the kinds, and how type, topics, status and priority are chosen ([design](../../../docs/redesign/design.md#packages)).
