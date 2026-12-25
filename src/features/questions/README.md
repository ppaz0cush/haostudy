# questions

Interview questions with hidden answers.

| Looking for                         | File                                    |
| ----------------------------------- | --------------------------------------- |
| Table columns, grouping, defaults   | `question-table.tsx`                    |
| Filters                             | `QuestionFilters.tsx`                   |
| Side panel, full page               | `QuestionPanel.tsx`, `QuestionPage.tsx` |
| Changes, bulk edits, context menu   | `question-actions.ts`                   |
| Hiding, revealing, editing, rating  | `AnswerSection.tsx`, `RecallRating.tsx` |
| Note about weak points              | `QuestionNote.tsx`                      |
| State of a running practice session | `practice-session.ts`                   |

- _Status_ is only ever set by hand. Its wording and colors come from `knowledge`, because concepts have the same.
- _Confidence set by hand_ is an edit. _Rating a recall_ is a review: it is added to the review history,
  which future spaced repetition needs. `questionActions.rate` returns the review; pass it when the same attempt is
  rated again, and exactly that review is corrected. An attempt ends when the answer is hidden or after five minutes.
- The practice session is stored here because the table starts sessions; `features/revision` shows them. It is the same in every
  tab, and it only knows which reviews it made: what they say comes from the reviews themselves, which can be undone.

Spec: `openspec/specs/questions`. Tests: `tests/e2e/questions.spec.ts`.
