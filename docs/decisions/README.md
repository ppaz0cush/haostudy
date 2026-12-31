# Decisions

Why the project is built the way it is. Write a new record when a choice is expensive to reverse or when somebody
would otherwise ask "why not …?". Do not rewrite old records; add a new one that replaces them. Keep it to one page:
context, decision, consequences.

| Record                                          | Topic                                                      |
| ----------------------------------------------- | ---------------------------------------------------------- |
| [0001](0001-local-first-data-layer.md)          | All metadata in memory, saving in the background           |
| [0002](0002-frontend-stack.md)                  | React, TypeScript, Vite, Tailwind, Base UI, Oxlint         |
| [0003](0003-rich-text.md)                       | BlockNote behind our own document format                   |
| [0004](0004-canvas-and-graph.md)                | React Flow and our own layout                              |
| [0005](0005-tables.md)                          | A small table model of our own                             |
| [0006](0006-development-workflow.md)            | Specs, agent instructions, skills                          |
| [0007](0007-drawings.md)                        | Excalidraw behind our own drawing record                   |
| [0008](0008-ai-access.md)                       | AI access through the open tab (until 0015)                |
| [0009](0009-backups-and-updates.md)             | Backups as archives, copies before updates                 |
| [0010](0010-server.md)                          | A server on Cloudflare, one revision for all data          |
| [0011](0011-tools-and-data-on-this-computer.md) | Data in a folder of its own, tools that run the app's code |
| [0012](0012-one-api-for-assistants.md)          | One implementation for programs and AI assistants          |
| [0013](0013-finished-versions.md)               | Only what is on `main` opens the user's data               |
| [0014](0014-expectations.md)                    | Agents get expectations, not instructions                  |
| [0015](0015-ai-connection.md)                   | AIs connect with the server, by the open standard          |
| [0016](0016-merging-publishes.md)               | Merging publishes, and there is no backup every night      |
| [0017](0017-only-the-user-draws.md)             | AIs and programs see what is drawn, and only he draws      |
| [0018](0018-draft.md)                           | Draft is a second workspace in the same database           |
| [0019](0019-main-has-an-address.md)             | The main workspace is under `/main`, the API is not        |
| [0020](0020-render.md)                          | Pages of Render have an address of their own               |
| [0021](0021-shared-kinds.md)                    | Both workspaces share the kinds of connection              |
| [0022](0022-wiki-and-diagrams.md)               | A wiki is a concept, and a diagram is part of its text     |
| [0023](0023-mindmaps.md)                        | A mindmap is a drawing with a format of its own            |
