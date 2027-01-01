# concepts

The page of a concept in Tech and Life, the same in the side panel, and everything that is done with one concept: making, connecting and deleting it. It takes the place of `knowledge`, `questions` and
`templates` ([design](../../../docs/redesign/design.md#features)). Everywhere else, `openConcept` in `src/navigation` opens it.

| Looking for                                                       | File                                                           |
| ----------------------------------------------------------------- | -------------------------------------------------------------- |
| The page, the side panel                                          | `ConceptPage.tsx`, `ConceptPanel.tsx`                          |
| What both show: name and fields, text, what is below it           | `ConceptHeading.tsx`, `ConceptText.tsx`, `ConceptSections.tsx` |
| The row of fields. The fields themselves are in `features/fields` | `ConceptFields.tsx`                                            |
| Changes with their wording and undo, and the menu of a concept    | `concept-actions.ts`                                           |
| “+ New”: a name, Enter, and its page or its drawing opens         | `new-concept.ts`, `ask-for-name.tsx`                           |
| Lines in both directions, and adding one                          | `lines`                                                        |
| The drawings and pages that lead to a concept                     | `AppearsIn.tsx`, which asks `usesOf` in `src/data`             |
| Deleting, with the question what goes along                       | `deleting`                                                     |
| A question in a text                                              | `question-block.tsx`                                           |

- How a long text is read and written, with its outline, is `features/reading`. What can be done with a line is `lineMenu` in `features/drawings`, because every graph offers the same.
- **Everything in Tech and Life deletes concepts with `removeConcepts`.** It asks only when a drawing on the page leads to other concepts, and is one step for undo. What is used where says `findOnlyUsedHere`
  in `src/data`.
- `just-created.ts` remembers the concept that was just named until its text has appeared, which then takes the keyboard.
- A page that is made together with a drawing has an empty line below it: nobody can write behind a drawing otherwise.
- The block of a question has its address as `href`, so whatever looks for links in a text finds it. Deleting the block leaves the question. A page that starts
  with a template gets questions of its own, with their answers and their line to it.

Two lists are filled by others in `src/app/plugged-in.ts`. The comments of their types say what an entry has to do:

- **A section on the page of a concept** (`concept-sections.ts`), such as its lines or its results. Its head is `FoldingSection` in `shared/ui`.
- **An entry of “+ New”** (`new-entries.ts`). The button is in `features/tables`. The list is here, because whoever makes concepts is above `documents` and `drawings`, and cannot be imported by them: one
  entry for each kind of drawing is made here from `OFFERED_DRAWINGS`.
