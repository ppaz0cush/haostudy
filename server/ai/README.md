# ai

Every AI that speaks the Model Context Protocol reads and changes HaoStudy through this folder, at one address: `/mcp`. What the user should know about it is in
[docs/ai.md](../../docs/ai.md).

```
request ─► routes.ts: who is it? ─► mcp.ts: may it? is the input right? ─► a tool ─► the services of the API ─► mcp.ts: is it too long?
```

A tool calls the services of the API directly (`server/concepts`, `server/topics`, …) and takes its inputs from their `schema.ts`. So nothing is described,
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
| `names.ts`                          | Which fields of a record an AI is not told, with the reason                                                 |
| `size.ts`                           | Pages and parts, without cutting a letter or an emoji in two                                                |
| `words.ts`                          | Texts of the API name its routes. This puts the name of the tool there that does the same                   |
| `describe.ts`                       | How a tool is described. What is wrong with an input: `server/http/issues.ts`                               |
| `published-tools.json`, `complete/` | What has to stay, and what may be missing: see below                                                        |

## Rules

- **An AI knows nothing but the descriptions.** Write for somebody who has never seen the app: what the tool is for, when another one is better, what a word of the app
  means. An error says what to do instead.
- **Every tool is there for Tech and Life.** `tool.ts` gives it the optional input `workspace`, and `env` is that of the workspace that it is asked for. An `id` that is an address decides by itself, and without both it is about Tech. `isForAll` is for what
  belongs to neither: the settings. A tool about practice says in Life why there is none, before anything happens (`about`).
- **Flat inputs, with the names of the API** (`topicIds`). No references, no choice between objects: Gemini and others do not understand them.
- **An AI can do everything that the user can do, except draw,** because that takes [too much computing](../../docs/decisions/0017-only-the-user-draws.md). Whoever tries it gets the reason and the offer to write Mermaid instead (`ONLY_HE_DRAWS` in `server/documents/text.ts`, `tools/gone.ts`). What needs his password is refused as well, above all making something public.
- **Only when he asks for it.** What he would not want behind his back, such as a line, a status or a deletion, says so in its description, and `instructions.ts` asks every AI to propose it first.
- **The words of the model are explained in `instructions.ts` and `get_overview`,** because nobody knows them from elsewhere: concept, type, topic, field, table view, line, status, due.
- **At most 40,000 characters for an answer**, 2,000 for a description, 80,000 for the list of all tools. A tool makes pages (`fitting`) or parts (`partOf`)
  itself and says how to go on. `mcp.ts` refuses what is still too long, instead of letting the AI cut it off unseen.
- **What was published stays.** ChatGPT keeps the list of tools as it was on the day of connecting. New tools and new optional inputs are fine, everything else would break it. What is taken away is in `tools/gone.ts` with what to use instead. The list began anew with the one model in January 2027, because he connects his AIs again.
- **The answers of `search` and `fetch` have the form that ChatGPT asks for** (`output`), and only these two. Something may be added to it.
- **10 ms of computing at Cloudflare.** `npm run test:perf` measures the largest answers (`src/data/testing-ai.ts`).
- What was asked for is never logged.

## What changes something

- **One call is one step:** all of it or nothing, one entry in the history, one version. So a tool calls `edit` once. The services give it the parts (`Step` in
  [server/shared/steps.ts](../shared/steps.ts): what to load, what to change), and the routes of the API are made of the same ones.
- **`tools/saving.ts` has what the `save_…` tools share.** With an `id` something changes, without one it is created: an AI chooses better between few tools.
- **Everything belongs to a `job`,** which is what the user has asked for. He can take it back as a whole.
- **A text that exists is only changed by `edit_text`,** block by block or as a whole. What is left out of a block that is sent back stays as it is, also what is nested in it.
- **Whatever takes the place of something needs the `version` that was read:** blocks of a text, every list. So nobody writes over what the user has added meanwhile. Titles and choices do not need it, and adding neither.
  - The same goes for what he writes down for himself: a note on a line, and "Missed" (`HIS_WORDS` in `tools/saving.ts`).
  - Whatever shows such a thing says its version, unless it was shortened.
  - A change that was made with the version answers with the next one, for another change without reading again. One that was made without it does not, because the AI may not know what else is there. A refusal
    never says the version either, but how to read.
- **What another website would be asked for becomes a link** ([server/documents/outside.ts](../documents/outside.ts)): images, videos, audio and files with an address outside, unless this text showed the same address before. An AI can be misled by
  what it reads, and an image with the user's notes in its address would tell them to a stranger as soon as he opens the text. Keys at `/api/v1` are the user's own programs, and may link images.
- **A concept cannot get a name that another one has,** neither as its name nor in `otherNames`. The refusal has the id of that one ([server/shared/names.ts](../shared/names.ts)), so that the AI extends it or asks the user. Two topics may have the same name, and then the answer says so.
- **A call that creates something and is repeated within ten minutes creates nothing twice,** because an AI repeats a call when its answer was lost. It gets the same answer, as long as nothing
  of it was changed or deleted since ([server/shared/remembered-answers.ts](../shared/remembered-answers.ts)).
- **30,000 characters of text for a call,** and 50 concepts. More does not fit into the computing time of the free plan ([measured](../../docs/testing.md#performance)).
- **Pages of Render are no records,** so they have a service of their own, and notes in the job of their own (`server/render/programs.ts`, `server/activity/pages.ts`). 200,000 characters for a call: a longer page is made in several, with `find`.
- `startWriter` ([server/testing/ai-writer.ts](../testing/ai-writer.ts)) is an AI for the tests.

## Adding something

**A tool:** a file in `tools/`, a line in `tools/index.ts`, and in `covers` the routes of the API that nobody needs any more who has it. If it changes something, use
`defineChange`: then it belongs to a job that the user can take back, and is refused to whoever may only read. Then write the tool down in the list of what stays: `npx vitest run --project server server/ai/published -u`.
ChatGPT shows a new tool only after the user has pressed "Refresh" at HaoStudy in its settings (as of December 2026), so tell him.

**Anything else in the app:** run `npx vitest run --project server server/ai` and `npx vitest run src/app/ai-pages.test.tsx`. They say what is missing, where it goes, and are part of `npm run check`.

Then try it with a real AI, best with a small and cheap one: what it understands, all understand. Look at which tools it calls. A long way to a simple answer means
that a description or an answer lacks something.

**Never with HaoStudy tools that you have yourself:** they lead to the website, with the user's notes. The app of `npm run dev` is another one, at `/mcp` of the address that it
says. Once it has the demo content, a key for it comes from its Settings, _AI access_, or while it is stopped from
`npm run --silent tool -- create-key <name> --data .wrangler`. One call, as an AI makes it:

```bash
curl -s "$(cat .wrangler/address)mcp" -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search","arguments":{"query":"redis"}}}'
```

**There, an AI can also `draw`** ([server/testing/draw](../testing/draw/tool.ts)), because whoever tries out drawings needs some with something on them, and has no hands. The user has asked for it ([why](../../docs/decisions/0017-only-the-user-draws.md)). It is test code, and no build contains it.

- `on` is a concept: a new drawing at the end of its page, `kind` graph, mindmap or excalidraw. `on` is a drawing: it changes while you have it open in a browser, as on another computer. What you do not name stays, and without `things` it says what is there.
- `things` is one flat list for all three: `{"id":"a","words":"Cache"}`, `{"id":"b","concept":"cpt_redis","note":"fast"}`, `{"id":"ab","type":"arrow","from":"a","to":"b","words":"uses"}`. The description of the tool has the rest.

## How it stays complete

An AI has to be able to do whatever the user can do, except draw and what needs his password (above). So the tests compare the app with the tools and name everything that no tool has:

| What is new                                          | Who notices                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| A route of the API, one of its parameters or answers | `complete/routes.test.ts`, `complete/records.test.ts`                         |
| An operation in `src/domain/operations`              | `complete/routes.test.ts`: which route does the same?                         |
| A kind of record, or a field of one                  | The compiler, then `complete/records.test.ts`: is it told? can it be changed? |
| A setting                                            | The compiler, then `complete/records.test.ts`                                 |
| A page, a section of the settings                    | `src/app/ai-pages.test.tsx`                                                   |
| Something that is only stored in the browser         | `src/app/ai-pages.test.tsx`                                                   |

Exceptions are in `complete/exceptions.ts`, each with its reason, and the tests check the reasons: what only the user may do has to be refused to a key, what "only finds" must not write.
"Nobody has made a tool yet" is no reason.

**What nobody notices:** something that a page works out in the browser from data that exist already, such as a new way of counting. If the user would ask an AI about it, it belongs into a
service of the server, and there the tests see it.
