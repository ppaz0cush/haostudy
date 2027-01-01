# fields

How the facts about a concept look and how they are changed: the same in a table, on the page of a concept and in the settings. So it is below `tables` and `concepts`, and knows neither.

- **`useFacts`** has all of them, ready-made ones and the fields of the user: name, icon, how the value looks (`render`), and how it is changed (`edit`, in a popup, for one concept or for several).
  Whoever shows facts goes through this list, so a new one appears everywhere.
- **What a field holds** (choices, text, number, date) is a `FieldKind` (`field-kind.ts`): a file in `kinds` and one line in `FIELD_KINDS` (`field-kinds.ts`). Everybody asks `fieldKindOf`, so nothing else names one.
- **`changeConcepts`** is how a change of one or several concepts becomes one step with a message. With several, lists such as topics are never replaced: each gets what was added, and loses what was taken away.
- **`ChoicePicker` and `TopicPicker`** choose types, choices and topics, which are made, renamed, recolored, moved and deleted in the same list. `topicActions` and `fieldActions` have the wording and the undo.
- **`NameTaken`** is what a field says about a name that another concept has, and `useNameProblem` is that for a field in which one is renamed. `OtherNames.tsx` is the list behind “Other names”.
- **The order of choices** is the order of sorting. He drags them in `ChoicePicker` or in the settings.
- **`defaultEntry`** is the entry “New concepts get…” in the menu of a column. What he chooses there belongs to the table view, and `givenInTable` in the domain says what a new concept gets in the end.
- **Dates are filled in by the app, and he can correct them** (`DatesEditor.tsx`): Created, Modified, and Practiced, which is the date of the last result. Such a fact has `isCorrection`, so nobody offers to add it.
- **`openNewField`** asks for a name and for what a new field holds. `fieldMenu` is what can be done with one.

What a filter can ask of each, and how it sorts, is in the domain (`domain/queries/table-fields.ts`, `domain/queries/table-sorting.ts`).
