# ai

Every AI that speaks the Model Context Protocol reads HaoStudy through this folder, at one address: `/mcp`. What the user should know about it is in
[docs/ai.md](../../docs/ai.md).

```
request ─► routes.ts: who is it? ─► mcp.ts: may it? is the input right? ─► a tool ─► the services of the API ─► mcp.ts: is it too long?
```

A tool calls the services of the API directly (`server/concepts`, `server/questions`, …) and takes its inputs from their `schema.ts`. So nothing is described,
checked or decided a second time, and a rule that holds for the API holds for AIs.

| File                                | What it is for                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `tools/`                            | One file for each tool. `index.ts` is the list, in the order in which an AI reads it                        |
| `things/`                           | One record as `fetch` tells it: title, text, address, fields. The compiler asks for a new kind              |
| `tool.ts`                           | What a tool is made of. `defineTool` for reading, `defineChange` for everything else                        |
| `mcp.ts`                            | The protocol, and the only place that checks permission, input, errors and size                             |
| `instructions.ts`                   | What every AI is told once, before anything else                                                            |
| `lists.ts`                          | What `list_records` can list, and with which filters                                                        |
| `addresses.ts`, `pages.ts`          | Where something is in the app, what an address of the app means, and what each page and each setting is for |
| `names.ts`                          | What the fields of a record are called for programs                                                         |
| `size.ts`                           | Pages and parts, without cutting a letter or an emoji in two                                                |
| `words.ts`                          | Texts of the API name its routes. This puts the name of the tool there that does the same                   |
| `describe.ts`, `issues.ts`          | How a tool and a wrong input are described                                                                  |
| `published-tools.json`, `complete/` | What has to stay, and what may be missing: see below                                                        |

## Rules

- **An AI knows nothing but the descriptions.** Write for somebody who has never seen the app: what the tool is for, when another one is better, what a word of the app
  means. An error says what to do instead.
- **Flat inputs, with the names of the API** (`topicIds`). No references, no choice between objects: Gemini and others do not understand them.
- **At most 40,000 characters for an answer**, 2,000 for a description, 60,000 for the list of all tools. A tool makes pages (`fitting`) or parts (`partOf`)
  itself and says how to go on. `mcp.ts` refuses what is still too long, instead of letting the AI cut it off unseen.
- **What was published stays.** ChatGPT keeps the list of tools as it was on the day of connecting. New tools and new optional inputs are fine, everything else would break it.
- **The answers of `search` and `fetch` have the form that ChatGPT asks for** (`output`), and only these two. Something may be added to it.
- **10 ms of computing at Cloudflare.** `npm run test:perf` measures the largest answers (`src/data/testing-ai.ts`).
- What was asked for is never logged.

## Adding something

**A tool:** a file in `tools/`, a line in `tools/index.ts`, and in `covers` the routes of the API that nobody needs any more who has it. If it changes something, use
`defineChange`: then it belongs to a job that the user can take back, and is refused to whoever may only read. Take what it covers out of `LATER`
in `complete/exceptions.ts`, and write the tool down in the list of what stays: `npx vitest run --project server server/ai/published -u`.

**Anything else in the app:** run `npx vitest run --project server server/ai` and `npx vitest run src/app/ai-pages.test.tsx`. They say what is missing, where it goes, and are part of `npm run check`.

Then try it with a real AI, best with a small and cheap one: what it understands, all understand. Look at which tools it calls. A long way to a simple answer means
that a description or an answer lacks something.

## How it stays complete

An AI has to be able to do whatever the user can do. So the tests compare the app with the tools and name everything that no tool has:

| What is new                                          | Who notices                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| A route of the API, one of its parameters or answers | `complete/routes.test.ts`, `complete/records.test.ts`                         |
| An operation in `src/domain/operations`              | `complete/routes.test.ts`: which route does the same?                         |
| A kind of record, or a field of one                  | The compiler, then `complete/records.test.ts`: is it told? can it be changed? |
| A filter of a saved view, a setting                  | The compiler, then `complete/records.test.ts`                                 |
| A page, a section of the settings                    | `src/app/ai-pages.test.tsx`                                                   |
| Something that is only stored in the browser         | `src/app/ai-pages.test.tsx`                                                   |

Exceptions are in `complete/exceptions.ts`, each with its reason, and the tests check the reasons: what only the user may do has to be refused to a key, what "only finds" must not write.
"Nobody has made a tool yet" is no reason. `LATER` and `STEP_3` are for what `openspec/changes/add-ai-connection` still adds. When they are empty they go, and never come back.

**What nobody notices:** something that a page works out in the browser from data that exist already, such as a new way of counting. If the user would ask an AI about it, it belongs into a
service of the server, and there the tests see it.
