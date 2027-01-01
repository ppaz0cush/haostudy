# shared

Building blocks without any knowledge of concepts, tables or drawings.

| Folder           | Contains                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `styles/`        | `tokens.css`: every color, size and font, for both themes. **Restyle the app here**                                                                                                  |
| `config/`        | `ui-config.ts`: sizes and timings to tune. `build-info.ts`: the version that is running. `space.ts`: the workspace of this page, whether it is practiced, and whether this is Render |
| `preferences/`   | What the user chooses in Settings, and how it is applied                                                                                                                             |
| `shortcuts/`     | `registry.ts`: every keyboard shortcut; the help page is generated from it                                                                                                           |
| `ui/`            | The design system. Base UI is wrapped here and nowhere else                                                                                                                          |
| `ui/data-table`  | Virtualized table; `table-model.ts` holds sorting and column rules without React. A page with one uses `useTableKeys`                                                                |
| `lib/`, `hooks/` | Small helpers: formats, persisted view state, debouncing, `useLoaded` and `useRecheck` for what is not in memory. `registry.ts`: a list that one feature reads and others fill       |

## Conventions

- One menu, one popover and one dialog exist for the whole app. Open them with `openMenu`,
  `openPopover` and `confirm` from `ui/overlays.ts`; do not render your own.
- Popover content stays open while data changes, so pass a `Live` value (`lib/live.ts`) or read the store.
- An action in a `toast` that undoes something returns what `undoHandle` returned, so that the user is told when it was kept.
- Components take `tone` (a palette name) instead of colors. `data-tone` maps it to theme colors.
- View state that should survive a restart uses `createPersistedStore`, with a check and a fallback for each key (`z` comes from
  the same file). Knowledge never does.
- App-wide shortcuts are fallbacks: a page or panel can use the same key for something more specific.
- Keys that act on a selection next to the side panel pass `outsidePanel` to `useShortcut`: in the panel (`data-panel`), Delete
  or Escape mean something else. The user is still in the panel when what had the focus there has disappeared.
