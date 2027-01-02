# Decisions

Why the project is built the way it is. Write a new record when a choice is expensive to reverse or when somebody
would otherwise ask "why not …?". Do not rewrite old records; add a new one that replaces them, and delete what is only about things that are gone. Keep it to one page:
context, decision, consequences.

| Record                                      | Topic                                                                              |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| [0001](0001-local-first-data-layer.md)      | All metadata in memory, saving in the background                                   |
| [0002](0002-frontend-stack.md)              | React, TypeScript, Vite, Tailwind, Base UI, Oxlint                                 |
| [0003](0003-rich-text.md)                   | BlockNote behind our own document format                                           |
| [0004](0004-canvas-and-graph.md)            | React Flow and our own layout                                                      |
| [0005](0005-tables.md)                      | A small table model of our own                                                     |
| [0006](0006-development-workflow.md)        | Specs, agent instructions, skills                                                  |
| [0007](0007-drawings.md)                    | Excalidraw behind our own drawing record                                           |
| [0008](0008-ai-access.md)                   | AI access through the open tab (until 0015)                                        |
| [0009](0009-backups-and-updates.md)         | Backups as archives, copies before updates                                         |
| [0010](0010-server.md)                      | A server on Cloudflare, one revision for all data                                  |
| [0012](0012-one-api-for-assistants.md)      | One implementation for programs and AI assistants                                  |
| [0014](0014-expectations.md)                | Agents get expectations, not instructions                                          |
| [0015](0015-ai-connection.md)               | AIs connect with the server, by the open standard                                  |
| [0016](0016-merging-publishes.md)           | Merging publishes, and there is no backup every night                              |
| [0017](0017-only-the-user-draws.md)         | AIs and programs do what he asks for, except draw                                  |
| [0019](0019-main-has-an-address.md)         | The main workspace is under `/main`, the API is not                                |
| [0020](0020-render.md)                      | Pages of Render have an address of their own                                       |
| [0023](0023-mindmaps.md)                    | A mindmap is a drawing with a format of its own                                    |
| [0024](0024-only-on-the-website.md)         | The app is on the website only, tools run its code                                 |
| [0025](0025-everything-is-a-concept.md)     | One root, two workspaces, a new database                                           |
| [0026](0026-shared-kinds.md)                | Tech and Life share the kinds of line                                              |
| [0027](0027-sharing.md)                     | What is public stands in one list                                                  |
| [0028](0028-private-pages.md)               | A private page of Render opens with a pass, and is a stranger for every other page |
| [0029](0029-columns.md)                     | Columns are BlockNote's add-on, and the project has the license GPL-3.0            |
| [0030](0030-private-pages-remember.md)      | A private page of Render remembers what he ticks                                   |
| [0031](0031-render-lists-what-is-public.md) | Render lists everything that is public, and has no archive                         |
