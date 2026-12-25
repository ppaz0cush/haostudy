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

- **A new tool** needs an entry in `tools.ts`, which also states whether it changes data, and a function in `connection.ts`. The compiler
  reports what is missing. Descriptions are all an assistant knows, so write them for somebody who has never seen the app.
- `tools.ts` is loaded by Node without the app's build. It must not import anything.
- The API of the server (`docs/api.md`) answers the same questions. Keep the names and the form of a record alike in both, for example a
  connection or `isComplete`. What is archived is part of every record, and marked, because the user has only put it away.
- Read content with `readContent`, never with `loadDocument`: its cache is meant for what is on screen.
- `get_settings` has a list of what may be read. Never return all of localStorage: it holds the key and unsaved records.
- Mark elements that show a secret with `data-private`.
- `navigate` is refused while the user is drawing or writing, because the next keys would act on the new page.
- Before a tab says that it is ready, it asks our server for changes. A page in the background would not know what a program has just
  written, nor that it is signed out or from before an update. Then it is `unable`, and another tab is asked.
- `TOOLS_VERSION` finds pages from before an update that changed the tools. A page that only looks different is still good enough.
- Once the server has told a tab to `go`, the call may have been carried out. It is never repeated in another tab.

## Before a tool may write

Tools only read so far. One that writes must not cost the user any text:

1. **Records** are changed with `transact` and a label, so that the user can undo it.
2. **The text of a document** is not part of `transact`, and undoing does not bring it back. Load it with `loadDocument`, which is right
   here, because saving compares with the version in the cache. Change the blocks, and call `saveDocument(id, blocks, basedOn)` with
   the blocks that were loaded as `basedOn`. That combines the change with what the user is writing at that moment. Without
   `basedOn` the user's words are overwritten.
3. **Never write back Markdown from `get_record`.** Where `isComplete` is false, details would be gone. Convert only the new
   parts, with `markdownToBlocks` and an id prefix that is new in this document, and add them to the blocks that were loaded.
4. Set `changesData: true` for the tool, so that assistants know and can ask the user first.
5. Update what users and assistants are told: the text in Settings, the instructions in `mcp/plugin.ts`, and the spec.

Spec: `openspec/specs/ai-access`. Decision: `docs/decisions/0008-ai-access.md`. Tests: `mcp/mcp.test.ts`,
`tests/e2e/ai-access.spec.ts`.
