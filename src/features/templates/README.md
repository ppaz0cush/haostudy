# templates

What a new text can start with, such as the headings of every design problem.

- `saveAsTemplate` is the entry "Save as template…" in the menu of a concept or question. `SaveAsTemplate.tsx` asks for the name.
- `TemplateSettings.tsx` is the section in the settings: the list, or one template in the normal editor (`TemplateEditor.tsx`), depending on the address.
- `templateActions` has every change with its wording and undo.

Offering and inserting templates belongs to the editor: `features/documents/StartLine.tsx` (the quiet line in an empty text), `BlockMenu.tsx` ("/") and
`insert-template.ts`. A text that was started with a template is a copy and knows nothing about it (`data/copy-text.ts`), drawings included.

The four templates that exist from the beginning are records like all others. They come from the migration of the data (`domain/starting-templates.ts`), so
one that the user deletes stays deleted. Never change them there: that would be a new migration, and the user has his own by now.

Spec: `openspec/specs/templates`. Tests: `tests/e2e/templates.spec.ts`, `src/domain/document/copy-blocks.test.ts`.
