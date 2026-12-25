# ai-access

Lets AI assistants on this computer read the app and open pages in it, through the Model Context Protocol (MCP).

```
assistant ── POST /mcp ──► Vite server (mcp/) ◄── WebSocket /mcp/tab ── this feature, in every open tab ── GET ──► server/
```

There are two ways for assistants, and one implementation of what both can do:

- **With a key** (`docs/api.md`) an assistant uses the API of the server directly. It can read and change everything, also while the app is
  closed.
- **Through an open tab** (this feature) it needs no terminal, and sees what only a tab knows: the screen, the settings, and records as they
  are stored. Whatever the API can answer, the tab asks the API (`ask-server.ts`), after it has saved what was typed a moment ago. So an
  improvement of a route reaches both.

| File                  | Responsibility                                                                  |
| --------------------- | ------------------------------------------------------------------------------- |
| `tools.ts`            | Names, descriptions and arguments of the tools; messages between tab and server |
| `connection.ts`       | Connects while access is on, answers calls, removes the key from every answer   |
| `ask-server.ts`       | Saves, then asks the API                                                        |
| `read-tools.ts`       | Overview, search, graph, records, files                                         |
| `app-tools.ts`        | Settings, the current screen, opening pages                                     |
| `describe-element.ts` | Writes down what a part of the page shows                                       |
| `access-store.ts`     | The switch and the key                                                          |

On the server: `mcp/plugin.ts` (protocol), `mcp/access.ts` (who may connect), `mcp/tabs.ts` (which tab answers).

- **A new tool** needs an entry in `tools.ts`, which also states whether it changes data, and a function in `connection.ts`. The compiler
  reports what is missing. Descriptions are all an assistant knows, so write them for somebody who has never seen the app.
- `tools.ts` is loaded by Node without the app's build. It must not import anything.
- **A new question about the data** is a route of the API first. The tool asks it with `askServer` and passes the answer on as it is.
- **A new kind of record** has to be in `COLLECTIONS` of `tools.ts`; the compiler reports it in `read-tools.ts`. `get_record` returns it
  as it is stored. If the API has more to say about it, add its parts to `PARTS`.
- What is archived is part of every answer, and marked, because the user has only put it away.
- Read stored content with `readContent`, never with `loadDocument`: its cache is meant for what is on screen.
- `get_settings` has a list of what may be read. Never return all of localStorage: it holds the key and unsaved records.
- Mark elements that show a secret with `data-private`.
- `navigate` is refused while the user is drawing or writing, because the next keys would act on the new page.
- Before a tab says that it is ready, it asks our server for changes. A page in the background would not know what a program has just
  written, nor that it is signed out or from before an update. Then it is `unable`, and another tab is asked.
- `TOOLS_VERSION` finds pages from before an update that changed the tools. A page that only looks different is still good enough.
- Once the server has told a tab to `go`, the call may have been carried out. It is never repeated in another tab.

## Before a tool may write

Tools only read so far. Whoever wants to change something uses a key. A tool that writes should ask the API as well, because the API changes
texts block by block, combines a change with what somebody else has written, and keeps what was there before. Three things are missing:

1. The history has to name the assistant. A request of a tab counts as the user's own.
2. The tab has to ask for changes afterwards (`checkNow`), or the user sees them only half a minute later.
3. Users and assistants are told that tools cannot change anything: `changesData` in `tools.ts`, the text in Settings, the instructions in
   `mcp/plugin.ts`, and the spec.

Never change the user's text from here with what `get_record` returned: where `isComplete` is false, details would be gone.

Spec: `openspec/specs/ai-access`. Decisions: `docs/decisions/0008-ai-access.md` and `0012-one-api-for-assistants.md`. Tests: `mcp/mcp.test.ts`,
`tests/e2e/ai-access.spec.ts`.
