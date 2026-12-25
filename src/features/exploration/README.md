# exploration

Finds what is connected to a concept or a question across all boards. Nothing here is stored, except when the result is
saved as a board.

- `exploration-center.ts`: what is explored. A question is drawn as a node, but is never a concept: its concepts are
  `attachedIds`, and the lines to them are not connections. Commands that expect a concept check for it.
- `use-exploration.ts` collects the surroundings (`exploreFrom` in the domain), places them and builds nodes.
- `place-concepts.ts`: what is on screen stays where it is while expanding. Only when most concepts are new is
  everything arranged again, in rings by distance.
- `use-exploration-url.ts`: steps, direction and kinds of connection are in the URL; the concepts visited on
  the way are in the history entry. Back and forward therefore just work.
- `exploration-memory.ts` remembers expanded, hidden and moved concepts until the app is closed.
- `exploration-history.ts`: undo and redo of these, between the steps of the general history (`historyTurns` in the data layer).
- At most 120 concepts are drawn; the closest and best connected ones win.

Spec: `openspec/specs/exploration`. Tests: `place-concepts.test.ts`, `exploration-history.test.ts`, `tests/e2e/exploration.spec.ts`.
