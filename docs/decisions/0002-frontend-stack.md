# 0002 Frontend stack

**Context.** One developer, many AI agents, five years or more. Popular, documented and replaceable matters more than novel.

**Decision**

- **React 19 with React Compiler, TypeScript 7, Vite 8, React Router 8.** The combination agents know best. The compiler
  removes manual memoization.
- **Tailwind CSS 4 with tokens in one file.** Styles stay next to the markup, and the look is changed in one place.
- **Base UI for behavior** (focus, menus, dialogs, pickers), wrapped in `shared/ui`. BlockNote depends on it already, so
  Radix would be a second library for the same job. It also covers what `cmdk` and `sonner` would add.
- **Zustand** for the few stores, **Zod** only where data enters from outside.
- **Oxlint with type-aware rules instead of ESLint.** The ESLint plugins for TypeScript do not support TypeScript 7 yet,
  and Oxlint checks the project in under a second. **Prettier** formats. **dependency-cruiser** enforces module
  boundaries, **Knip** finds unused code.

**Not adopted:** a form library (there are no large forms), a data-fetching library (see 0001), a component kit that is
copied into the repository, such as shadcn/ui (more code to maintain than we need).

**Consequences.** Versions are pinned and at least three days old when installed. When the ESLint ecosystem has caught up,
switching back is a matter of configuration.
