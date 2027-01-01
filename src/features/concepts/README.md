# concepts

The page of a concept in Tech and Life, the same in the side panel, and everything that is done with one concept: making, connecting and deleting it. It takes the place of `knowledge`, `questions` and
`templates` ([design](../../../docs/redesign/design.md#features)). Everywhere else, `openConcept` in `src/navigation` opens it.

Two lists are filled by others in `src/app/plugged-in.ts`. The comments of their types say what an entry has to do:

- **A section on the page of a concept** (`concept-sections.ts`), such as its lines or its results. `ConceptSections.tsx` shows them.
- **An entry of “+ New”** (`new-entries.ts`). The button is in `features/tables`. The list is here, because whoever makes concepts is above `documents` and `drawings`, and cannot be imported by them: one
  entry for each kind of drawing is made here from `OFFERED_DRAWINGS`.

Until package B has built them, the page and the panel only show the name.
