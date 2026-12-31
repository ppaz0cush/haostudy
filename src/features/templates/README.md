# templates

What a new text can start with, such as the headings of every design problem. Each workspace has its own.

- `saveAsTemplate` is the entry "Save as template…" in the menu of a concept or question, and of the selected blocks in the text of a concept. `SaveAsTemplate.tsx` asks for the name.
- `TemplateSettings.tsx` is the list in the settings. A template has a page of its own, with the text, its diagrams and topics: `features/knowledge/TemplatePage.tsx`.
- `templateActions` has every change with its wording and undo, and `templateMenu` the menu of a template wherever it is listed.
- A concept from a template, with its text and topics, is created by `features/knowledge/new-concept.tsx`.

Offering and inserting templates belongs to the editor: `features/documents/StartLine.tsx` (the quiet line in an empty text), `BlockMenu.tsx` ("/") and
`insert-template.ts`. A text that was started with a template is a copy and knows nothing about it (`data/copy-text.ts`), its drawings and diagrams included.

The four templates that exist from the beginning, except in the Wiki, are records like all others. They come from the migration of the data (`domain/starting-templates.ts`), so
one that the user deletes stays deleted. Never change them there: that would be a new migration, and the user has his own by now.

Spec: `openspec/specs/templates`. Tests: `tests/e2e/templates.spec.ts`, `src/domain/document/copy-blocks.test.ts`.
