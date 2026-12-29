# draft

What there is only in Draft, the second workspace: “Mark as High” and “Clean up”. Everything else in Draft are the same features as in the main workspace
([why](../../../docs/decisions/0018-draft.md)), with `SPACE`, `BASE` and `HAS_QUESTIONS` from `src/shared/config/space.ts` where something differs.

| File                | Responsibility                                                          |
| ------------------- | ----------------------------------------------------------------------- |
| `tidy-draft.ts`     | Both actions, with their wording and undo                               |
| `CleanUpDialog.tsx` | The list of what would go. Nothing happens before the user agrees       |
| `DraftActions.tsx`  | The buttons in the sidebar. Ctrl+K takes the same list, `DRAFT_ACTIONS` |

## Rules

- **What stays is decided in the domain** (`src/domain/queries/tidying.ts`): boards with the priority High, concepts on them, and concepts that are High themselves. On a board that is
  a drawing, the concepts on it are those that its shapes lead to.
- **When it is not certain, nothing happens.** Drawings are not in memory. `readLinkedConcepts` in `src/data` asks for everything new, loads those of High boards, and
  fails when one cannot be read: a concept that is needed would look as if it was not.
- **Only what the user has seen on the list goes,** and only if it still would: the rule is applied once more when he agrees.
- Each of both is one step for undo, and one entry in the trash.
