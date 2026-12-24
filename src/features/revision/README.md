# revision

Preparing for an interview: choose a topic, read its basics, practice its questions.

| Page                 | Files                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------- |
| `/revision`          | `RevisionPage.tsx`, `SessionOptions.tsx`, `ConfidenceBar.tsx`                         |
| `/revision/practice` | `PracticePage.tsx`, `PracticeQuestion.tsx`, `PracticeSummary.tsx`                     |
| `/topics/:id/:tab`   | `TopicPage.tsx`, `TopicFundamentals.tsx`, `FundamentalsOutline.tsx`, `TopicGraph.tsx` |

- Which questions a session contains is a domain rule: `domain/queries/practice.ts`.
- Fundamentals use the reader, not the editor, so a dozen documents open at once.
- `TopicGraph` is loaded on demand, because it brings the whole canvas with it.
- A session survives a reload; the attempt sketched while practicing is deliberately not stored. What to
  remember goes into the question's note.

Spec: `openspec/specs/revision`. Tests: `tests/e2e/revision.spec.ts`.
