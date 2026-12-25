---
name: add-feature
description: Add a capability to HaoStudy, from a new property or action to a new page or feature module. Use to find the right places and not to miss any.
---

# Add a feature

Start from the user's goal, and check `docs/BACKLOG.md` and the spec for earlier thoughts.

## A new action on something that exists

1. Domain operation in `src/domain/operations` with a unit test, unless one fits.
2. Entry in the feature's `*-actions.ts` with its wording, and Undo in a toast if something disappears.
3. Offer it in the context menu. Add a shortcut in `shared/shortcuts/registry.ts` only for frequent actions.

## A new property

Follow `change-data-model` first. Then: table column, filter, grouping and side panel. In that order each step is usable.

## A new page in an existing feature

URL builder in `navigation/routes.ts`, route in `app/router.tsx`, export in the feature's `pages.ts`.

## Something that only the server knows

1. A route in `server`, if none fits ("Where a change goes" in `server/README.md`).
2. What app and server exchange, as a type in `src/contract`.
3. Method in `DataGateway` (`src/data/gateway/types.ts`), written in `src/data/server/gateway.ts` and passed on by `simulated.ts`,
   so that failures can be tried in the developer settings. A function for features in `src/data`, exported in `index.ts`.
4. The screen says what does not work without a connection, and everything else goes on.

## A new feature module

1. Create it only for a separate capability with its own screens or its own data. Otherwise extend an existing one.
2. Folder in `src/features` with `README.md`, `index.ts` (for other features), `pages.ts` (for the router).
3. Add it to `FEATURE_DEPENDENCIES` in `.dependency-cruiser.cjs`. Fewer dependencies are better; prefer links.
4. New spec in `openspec/specs/<capability>/spec.md`, new file in `tests/e2e`.

## Always

- Copy the structure of the closest existing feature. `knowledge` is the reference for tables, `boards` for canvases.
- Empty, loading and error states, both themes, keyboard use, and a narrow window with the side panel open.
- Finish with `verify-app`, then update the spec, the README and `docs/STATUS.md`.
