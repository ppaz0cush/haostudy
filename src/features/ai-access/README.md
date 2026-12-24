# ai-access

Lets AI assistants on this computer read the app and open pages in it, through the Model Context Protocol (MCP).

```
assistant ── POST /mcp ──► Vite server (mcp/) ◄── WebSocket /mcp/tab ── this feature, in every open tab
```

| File                  | Responsibility                                                                  |
| --------------------- | ------------------------------------------------------------------------------- |
| `tools.ts`            | Names, descriptions and arguments of the tools; messages between tab and server |
| `connection.ts`       | Connects while access is on, answers calls, removes the key from every answer   |
| `read-tools.ts`       | Overview, records, graph, files                                                 |
| `search.ts`           | Search in titles, documents and drawings                                        |
| `app-tools.ts`        | Settings, the current screen, opening pages                                     |
| `describe-element.ts` | Writes down what a part of the page shows                                       |
| `access-store.ts`     | The switch and the key                                                          |

On the server: `mcp/plugin.ts` (protocol), `mcp/access.ts` (who may connect), `mcp/tabs.ts` (which tab answers).

- **A new tool** needs an entry in `tools.ts` and a function in `connection.ts`. The compiler reports a missing one. Descriptions are all
  an assistant knows, so write them for somebody who has never seen the app.
- `tools.ts` is loaded by Node without the app's build. It must not import anything.
- Read content with `readContent`, never with `loadDocument`: its cache is meant for what is on screen.
- `get_settings` has a list of what may be read. Never return all of localStorage: it holds the key and unsaved records.
- Mark elements that show a secret with `data-private`.
- Tools only read. Before adding one that writes: use `transact` with a label, so that the user can undo it, and update the text in
  Settings, the instructions in `mcp/plugin.ts`, and the spec.

Spec: `openspec/specs/ai-access`. Decision: `docs/decisions/0008-ai-access.md`. Tests: `mcp/mcp.test.ts`,
`tests/e2e/ai-access.spec.ts`.
