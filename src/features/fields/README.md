# fields

How the facts about a concept look and how they are changed: the same in a table, on a card, on the page of a concept and in the settings. So it is below `tables` and `concepts`, and knows neither.

- **`useFacts`** has all of them, ready-made ones and the fields of the user: name, icon, how the value looks (`render`), and how it is changed (`edit`, in a popup, for one concept or for several).
  Whoever shows facts goes through this list, so a new one appears everywhere.
- **What a field holds** (choices, text, number, date) is a `FieldKind`: a file in `kinds` and one line in `FIELD_KINDS` (`field-kinds.ts`). Everybody asks `fieldKindOf`, so nothing else names one.
- **`changeConcepts`** is how a change of one or several concepts becomes one step with a message. With several, lists such as topics are never replaced: each gets what was added, and loses what was taken away.
- **`ChoicePicker` and `TopicPicker`** choose types, choices and topics, which are made, renamed, recolored, moved and deleted in the same list. `topicActions` and `fieldActions` have the wording and the undo.
- **`openNewField`** asks for a name and for what a new field holds. `fieldMenu` is what can be done with one.

What a filter can ask of each, and how it sorts, is in the domain (`queries/table-fields.ts`, `queries/table-sorting.ts`).
