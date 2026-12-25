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

1. URL builder in `navigation/routes.ts`, export in the feature's `pages.ts`, route in `app/router.tsx`. The first page of a feature
   also needs a line in `preloadFeatures` in `app/startup.ts`, or it does not open without a connection.
2. If the user can go there from everywhere: an entry in `app/shell/pages.ts`. Sidebar, command palette and shortcut follow from it.

A new page in the settings needs only a name in `SettingsSection` (`navigation/routes.ts`). The compiler asks for the rest.

## A new feature module

1. Create it only for a separate capability with its own screens or its own data. Otherwise extend an existing one.
2. Folder in `src/features` with `README.md`, `index.ts` (for other features), `pages.ts` (for the router).
3. Add it to `FEATURE_DEPENDENCIES` in `.dependency-cruiser.cjs`. Fewer dependencies are better; prefer links.
4. New spec in `openspec/specs/<capability>/spec.md`, new file in `tests/e2e`.

## Always

- Copy the structure of the closest existing feature. `knowledge` is the reference for tables, `boards` for canvases.
- Empty, loading and error states, both themes, keyboard use, and a narrow window with the side panel open.
- Finish with `verify-app`, then update the spec, the README and `docs/STATUS.md`.
