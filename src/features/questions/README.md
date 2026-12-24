# questions

Interview questions with hidden answers.

| Looking for                         | File                                    |
| ----------------------------------- | --------------------------------------- |
| Table columns, grouping, defaults   | `question-table.tsx`                    |
| Filters                             | `QuestionFilters.tsx`                   |
| Changes, bulk edits, context menu   | `question-actions.ts`                   |
| Hiding, revealing, editing, rating  | `AnswerSection.tsx`, `RecallRating.tsx` |
| State of a running practice session | `practice-session.ts`                   |

- _Confidence set by hand_ is an edit. _Rating a recall_ is a review: it is added to the review history,
  which future spaced repetition needs. Rating again right away corrects that review.
- The practice session is stored here because the table starts sessions; `features/revision` shows them.

Spec: `openspec/specs/questions`. Tests: `tests/e2e/questions.spec.ts`.
