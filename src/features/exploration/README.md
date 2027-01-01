# exploration

The concepts and lines around one concept, whatever drawings they are on. Its address is `routes.explore(id)`; the menu of a concept and the search lead there. Nothing
here is stored.

- `Exploration.tsx` is the page. A click on a concept opens its page beside it. Nodes are its own (`ExploredConcept.tsx`), in the color of their first topic; arrows, notes and the
  menu of a line are those of knowledge graphs, and the menu of a concept ends with what every concept has (`conceptMenu`).
- `use-exploration.ts` collects the surroundings (`exploreFrom` in the domain), places them and builds nodes.
- `place-concepts.ts`: what is on screen stays where it is while expanding. Only when most concepts are new is
  everything arranged again, in rings by distance.
- `use-exploration-url.ts`: steps, direction, kinds of lines and labels are in the URL; the concepts visited on
  the way are in the history entry. Back and forward therefore just work.
- `KindFilter.tsx`: the words that the user has written on a line are no kind, but can be chosen like one. The line keeps its
  kind, so it is also found by that. Words are compared without capitals (`ownLabels` in the domain).
- `exploration-memory.ts` remembers expanded, hidden and moved concepts until the app is closed.
- `exploration-history.ts`: undo and redo of these, between the steps of the general history (`historyTurns` in the data layer).
- At most 120 concepts are drawn; the closest and best connected ones win.

Tests: `place-concepts.test.tsx`, `exploration-history.test.ts`.
