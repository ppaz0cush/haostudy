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
| A full attempt: page, comparison    | `AttemptPage.tsx`, `AttemptCompare.tsx` |
| Its clock                           | `AttemptClock.tsx`, `attempt-clock.ts`  |
| Where it is started and continued   | `AttemptOffer.tsx`, `ReviewHistory.tsx` |
| State of a running practice session | `practice-session.ts`                   |

- _Status_ is only ever set by hand. Its wording and colors come from `knowledge`, because concepts have the same.
- _Confidence set by hand_ is an edit. _Rating a recall_ is a review: it is added to the review history,
  which future spaced repetition needs. `questionActions.rate` returns the review; pass it when the same attempt is
  rated again, and exactly that review is corrected. That ends when the answer is hidden or after five minutes.
- _A sketch_ (`session.attempt`) is the text in the small field of practice, and disappears. _An attempt_ is a record with a text of its own
  (`Attempt` in the domain), and stays. Starting one takes the sketch along.
- The clock of an attempt is counted in the browser every second and stored with the attempt every minute and when the page is left. A longer time that
  another tab or computer has stored wins. It uses the time since the page was opened (`performance.now`), because the clock of a computer can jump.
- The page of an attempt wraps the editor to get Ctrl+Enter before it does: the editor takes every Enter for itself.
- The practice session is stored here because the table starts sessions; `features/revision` shows them. It is the same in every
  tab, and it only knows which reviews it made: what they say comes from the reviews themselves, which can be undone.

Specs: `openspec/specs/questions`, `openspec/specs/attempts`. Tests: `tests/e2e/questions.spec.ts`, `tests/e2e/attempts.spec.ts`.
