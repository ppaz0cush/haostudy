# contract

What the app, the server and backup files have to agree on. Both sides import it, so it knows only the domain and Zod.

| File                         | Contains                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| `stored.ts`                  | The kinds of records: metadata, content that is loaded on demand, and files                 |
| `schemas.ts`                 | Checks for records that come from outside. The compiler reports when an entity has changed  |
| `migrations.ts`              | Upgrades records of every earlier data version, from 22 on. Append-only                     |
| `wire.ts`                    | Records as they travel: the content of documents and drawings is JSON within a string       |
| `api.ts`, `account.ts`       | Requests, answers and error codes of the API                                                |
| `activity.ts`                | What AIs have changed for the user, and what became of it when that was undone              |
| `ai.ts`                      | What an AI may do, and the addresses for it                                                 |
| `connect.ts`, `ai-client.ts` | What an AI asks for before it is let in, whether that is possible, and who it is            |
| `mentions.ts`                | Which pages lead to a concept, for programs                                                 |
| `uses.ts`                    | To which concepts pages and drawings lead, and which drawings a page shows                  |
| `render.ts`                  | The pages of Render, and the shared concepts in its list                                    |
| `history.ts`                 | Earlier versions, and the trash                                                             |
| `search.ts`                  | What a search finds, and how much it can look for at once                                   |
| `password.ts`                | Derives the proof of a password. The browser, the tools and the tests use the same function |

- **`currentSchemaVersion()`** is the version of the data format. The app sends it with every request, and the server refuses an
  app that was built for another one.
- A change here is a change of both sides. They are always deployed together, but an open tab can be older than the server.
- What has to be true after changing a stored type: [docs/database.md](../../docs/database.md#what-has-to-be-true-after-a-change).
