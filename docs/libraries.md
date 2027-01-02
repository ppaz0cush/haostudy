# Libraries

What each one is for, and what to do when it is abandoned or changes completely. Each has a reason that is written here, and an exact version.
`.dependency-cruiser.cjs` enforces who may import the ones that have an owner.

## Those that would hurt

| Library                                                 | For                                   | Known only to                                                                | The way out                                                                                                                                                                                       |
| ------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **BlockNote** (`@blocknote/*`, `@tiptap/pm`), below 1.0 | Writing texts                         | `features/documents`, `features/notes`                                       | Reading, Markdown, search and merging are our own code and need no editor. Another one means rewriting `BlockEditor`, the drawing blocks and the undo of outside changes: the largest work of all |
| **Excalidraw**, below 1.0                               | The canvas for drawings               | `features/drawings/excalidraw`, `vite.config.ts`                             | Every drawing also has an SVG, so all stay visible. [How to replace it](../src/features/drawings/README.md#replacing-excalidraw). Its scenes are stored as it writes them                         |
| **React Flow** (`@xyflow/react`)                        | Knowledge graphs, mindmaps, exploring | `features/graph-canvas`, `exploration`, `drawings/mindmap`, `drawings/graph` | Nodes and places are JSON of our own. The canvas is rewritten, no data changes                                                                                                                    |
| **Base UI**                                             | Menus, dialogs, pickers, focus        | `shared/ui`                                                                  | Replace it one component at a time behind the same props. BlockNote brings it as well                                                                                                             |
| **Cloudflare** (`wrangler`, `@cloudflare/*`)            | The server, also for development      | `server`, `tools/data`, `tools/release`, `wrangler.jsonc`, `vite.config.ts`  | The database is an SQLite file, and Node reads it without Cloudflare: `backup` still works. The server is Hono, which also runs in Node; D1 and R2 need a small replacement                       |
| **React**, React Router                                 | Everything visible                    | everywhere                                                                   | None that is worth planning                                                                                                                                                                       |

## The others in the app

| Library                                  | For                                     | Used in                               | The way out                                       |
| ---------------------------------------- | --------------------------------------- | ------------------------------------- | ------------------------------------------------- |
| `zustand`                                | The store                               | `data`, small stores elsewhere        | A few hundred lines, or another store             |
| `zod`                                    | Checking what comes from outside        | `contract`, `data`, `server`, `tools` | Would touch every schema in `contract`            |
| `hono`, `@hono/zod-openapi`              | Routes of the server, their description | `server`                              | Each route is a function; the description is lost |
| `@modelcontextprotocol/server`           | The protocol that all AIs speak         | `server/ai/mcp.ts`                    | One file: a few messages as JSON over HTTP        |
| `@tanstack/react-virtual`                | Long tables                             | `shared/ui/data-table`                | Two files                                         |
| `@shikijs/*`                             | Colors in code                          | `features/documents/highlight.ts`     | Code without colors                               |
| `@dagrejs/dagre`                         | Arranging a graph                       | `features/graph-canvas`               | One file                                          |
| `tailwindcss`, `clsx`, `tailwind-merge`  | Styles, and joining them (`cn`)         | everywhere, `shared/lib`              | `clsx` is finished rather than abandoned          |
| `lucide-react`, `@fontsource-variable/*` | Icons, fonts                            | everywhere, `shared/styles`           | Any others                                        |

## For development

They never reach the user, so replacing one costs time and no data.

| Library                                                                       | For                                                                             |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `vite`, `@vitejs/plugin-react`, `typescript`                                  | Building and types                                                              |
| `babel-plugin-react-compiler`, `@babel/core`, `@rolldown/plugin-babel`        | The React Compiler. Without it, the app works and is slower                     |
| `vitest`, `@testing-library/*`, `jsdom`, `fake-indexeddb`, `@playwright/test` | Tests                                                                           |
| `oxlint`, `oxlint-tsgolint`, `prettier`, `knip`, `dependency-cruiser`         | The rest of `npm run check` ([decision 0002](decisions/0002-frontend-stack.md)) |
| `@modelcontextprotocol/client`                                                | The tests ask the address for AIs like a real AI                                |
| `yaml`                                                                        | Example content                                                                 |

## Updating them

Rehearsed on 2026-12-26 with 17 outdated libraries: 15 needed nothing but the new number. Small steps every few months stay that easy.

- Dependabot proposes new versions every month (`.github/dependabot.yml`), and nothing is merged by itself. **He does not look at them:** whoever works on the project next takes them over, together with what he has asked for but as a
  pull request of its own, so that it can be taken back alone. Not in its proposals: `compatibility_date` in `wrangler.jsonc`, and the version of OpenSpec in `package.json`.
- `.npmrc` leaves out versions that are less than three days old, because most bad ones are noticed by then. When a hole is already being used and the repair is younger, take exactly that version:
  `npm install <library>@<version> --min-release-age=0`. "Check" stops every branch as long as `npm audit --omit=dev --audit-level=high` finds something that reaches him, so nothing else is published before.
- These belong together: the four of `@blocknote` with `@tiptap/pm`, which has to be the version of `@tiptap/core` that they bring; the four of `@shikijs`; `wrangler` with
  `@cloudflare/*`, so that `npm ls miniflare workerd` shows one version of each. The plug-in for Vite often lags a few days behind.
- A new Playwright needs its browser once more: `npx playwright install chromium`.
- `npx vitest run --project tools` creates and finds databases, so it fails when a new Wrangler keeps them in another place. Then adapt the path in
  `tools/data/folder.ts`.
- Going back works as long as the user has not written with the new version. After that, an older BlockNote or Excalidraw may not know what the newer one has
  stored.
- Node 24 gets corrections until about April 2028. `tests/build/node-version.test.ts` names every place that has its number. The user has to install a newer one
  himself.

## Held back on purpose

`npm outdated` keeps showing these, and Dependabot is told not to propose most of them (`.github/dependabot.yml`). Everything else can be updated.

| Library                                 | Stays at        | Until                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@babel/core`                           | 7               | `tests/build/react-compiler.test.ts` passes with 8 ([decision 0002](decisions/0002-frontend-stack.md))                                                                                                                                                                                                                                                                                                                         |
| `@cloudflare/vite-plugin`               | 1               | Somebody moves `wrangler.jsonc` to the new cloudflare.config.ts, which version 2 requires. The name of the file with the database comes from `preview_database_id` there (`tools/data/folder.ts`). Version 1 still gets corrections. Also look whether Cloudflare's new tool `cf` can export a database by then: it could not at the end of 2026, and the copy before every release needs that (`tools/release/production.ts`) |
| `wrangler`, `@cloudflare/vitest-plugin` | 4.176.1, 1.13.1 | A `@cloudflare/vite-plugin` 1.72.5 or later brings the same version of Wrangler as the new one: with 4.177.0 of 2026-12-22 there are two of Wrangler and of Miniflare. Nothing in it is needed here, and the hole in `ws` that `npm audit` reports is in both. It is only used while developing                                                                                                                                |
| `@types/node`                           | `.nvmrc`        | The project needs a newer Node. A test compares them                                                                                                                                                                                                                                                                                                                                                                           |

**Columns** (`@blocknote/xl-multi-column`) are the reason for the [license of the project](decisions/0029-columns.md). `column-blocks.ts` changes three things of the add-on by the names of its parts (`multiColumnDropHandler`, `columnResize`), and lets the cursor stand between two drawings in a column. When an update renames them, the add-on works as it is made, and `columns.spec` fails.

**BlockNote** refuses to open a text when the merged cells of a table do not fit together, and counts header rows and columns in its own way. `src/domain/document/tables.ts` is between it and what is stored, so look there first when an
update changes tables. What 0.59 has stored can be opened with 0.58: tried with 10,000 texts, of which 4,900 were edited at random. Only the number of header rows and columns can differ, in a table with cells that are merged downwards in its header
column. `TextColors.tsx` replaces the list of colors inside of its menus. It finds them by a class name, and its entries only work in them as long as both use one copy of Base UI (`npm ls @base-ui/react`).
`documents.spec` opens these menus and fails when an update changes that.

**Excalidraw** is changed while the app is built (`vite.config.ts`), so an update can break that. `drawings.spec` fails when the names of its files or the address of its
fonts no longer fit. Nothing fails when only the longer time for its font worker (`.ttl||1e3`) is gone: then the pictures of drawings are larger on a slow
start, so look for that text yourself. `package.json` also replaces three packages below it that had known vulnerabilities (`overrides`); see whether
`npm audit` still needs that.
