# Design

How it is built belongs into the READMEs of `server/ai`, `server/connect` and `server/activity` once it exists. This says what was decided before.

## 1. Addresses

| Address                                                                                       | For                                                                                    |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `/mcp`                                                                                        | All AIs, by the Model Context Protocol. `POST` only. Also takes a key                  |
| `/connect`                                                                                    | The page of the app on which the user lets an AI in: the "authorization endpoint"      |
| `/oauth/register`, `/oauth/token`, `/oauth/revoke`                                            | What an AI asks for itself: a name, tokens, the end                                    |
| `/.well-known/oauth-protected-resource`, the same with `/mcp`, `…/oauth-authorization-server` | How an AI finds all of this. Everything else below `/.well-known` is 404, not the page |

- Without a valid token, `/mcp` answers 401 with `WWW-Authenticate` to every method, before it looks at anything else. ChatGPT and Claude begin the sign-in only then.
- The library of the protocol's authors answers (`@modelcontextprotocol/server`), the version of 2026-07-28 and those before, without sessions. It costs 0.2 to 0.5 ms here.
- Other origins may ask on the website (`server/http/cross-origin.ts`), because cookies count for nothing at these addresses. On the own computer they may not.
- The page `/connect` needs `Cross-Origin-Opener-Policy: unsafe-none`. ChatGPT and Claude open it in a small window and wait for that. With the policy of all other pages, the
  browser would cut the connection between both, and the AI would believe that the user has closed the window.

## 2. Letting an AI in

OAuth 2.1 with PKCE (S256), as the standard asks for: an authorization code, short access tokens, refresh tokens that change. No library: the usual one for Cloudflare needs
another store (KV), where changes take up to a minute to be seen everywhere, and brings its own list of who has access.

**Who asks.** There is no table of clients, so a stranger can store nothing.

- _Client ID metadata document:_ the `client_id` is an `https` address with a path. The server fetches it **only after the password was right**, once, for the approval. Rules: `https`,
  no port but 443, no user name, no fragment, a public host name with a dot (no IP address, no `localhost`, `.local`, `.internal`, `.home.arpa`, `.test`…), no redirects, five seconds, 64 KB, JSON. Its `client_id` has to be
  the address itself. It has to accept that nobody proves who the client is (`none` in `token_endpoint_auth_methods_supported`, or `token_endpoint_auth_method` is `none` or missing).
  ChatGPT names both `none` and `private_key_jwt`, and takes `none` because we offer only that.
- _Dynamic registration_ (RFC 7591): `POST /oauth/register` checks what it gets and returns it as the `client_id`, encoded, as RFC 7591 allows (stateless). Nothing is stored or fetched, and
  everything is checked again at `/connect`. A signature would protect nothing, because everybody may register whatever he likes. Always `token_endpoint_auth_method: none`.
- _Where it leads back to:_ `https`, or `http` to `localhost`, `127.0.0.1` and `[::1]`. It has to be one that the client has named, exactly, only that the port does not matter for the own computer
  (RFC 8252; Claude Code and Copilot CLI choose a new one each time).

**The page.** Without loading the workspace. It says who asks: the **host** of the client in the first place, because its name is only what it calls itself; where the browser goes
afterwards, when that is another host; and a warning when it is a program on this computer, which cannot prove who it is. Then a choice, "Read only" (chosen at first) or "Read and write", the
password, "Connect", and "Cancel". The password is asked for even when the browser is signed in, as for a new key. It never leads anywhere by itself: an address that is wrong gets an explanation,
and only a click leads back to the AI. In both themes, with password managers, and in a small window (480 × 640).

**What is stored.** One row in `sessions` for each AI that was let in (`kind = 'ai'`, name, permission, `client_id`, `address`), and hashes of its tokens in `ai_tokens` (`0009_ai_connections.sql`).

| Token   | Begins with | Valid                                                                                                                                                                                      |
| ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Code    | `hsc_`      | 5 minutes, once. A second use ends the connection                                                                                                                                          |
| Access  | `hsa_`      | 1 hour, only at `/mcp`                                                                                                                                                                     |
| Refresh | `hsr_`      | 90 days after it was made, once. The same one again within ten minutes gets new ones as well: the answer was lost, or two processes of one CLI asked at the same time. Later it is refused |

The row expires with its latest refresh token, so an AI that is used stays connected, and one that is not disappears from the list. Every answer to an AI names the scope that it has: `read`, or `read write`.

## 3. Who may do what

- `permission` is `read` or `write`, for keys and AIs. It is read with every request, so a change counts from the next one.
- **One place for each way in.** `requireSession` refuses everything but reading to whoever may only read, and `server/ai/mcp.ts` every tool that does more than read. A new route or tool is safe
  without anybody thinking of it.
- An AI sees all tools, also when it may only read, and is told why one of them did nothing. ChatGPT keeps the list from the day of connecting, so a permission that is changed later would not work otherwise. Not `403`
  with `insufficient_scope`, which the standard suggests: it would open the page for signing in, again and again, for something that the user has decided.
- `requireBrowser` guards what only the user may do. There is no tool for any of it.
- After going back to the version before, AIs and keys that may only read are refused there, because it does not know their `kind`. They work again when the newer version is back.

## 4. The form of the tools

One list in `server/ai/tools`, for the website and the own computer. A tool calls the services of the API directly, with the schemas of the API, so what a field means is written once.

- **Flat inputs.** No references, no recursion, no choice between objects: Gemini and others do not understand them. Names as in the API (`topicIds`).
- `effect` is `reads`, `changes` or `deletes`, and becomes `readOnlyHint` and `destructiveHint`.
- Everything that changes something has the input `job`: what the user has asked for, in a few words, the same for everything that belongs together. See 5.
- Answers are JSON in one text. `search` and `fetch` also have the form that ChatGPT needs for company knowledge and research (`results` with `id`, `title`, `url`; and `id`, `title`, `text`, `url`, `metadata`). Every answer about
  something that has a page contains its `url`: that replaces opening pages, for which a tab is needed.
- A text longer than 60,000 characters comes in parts.
- All descriptions together stay below 60,000 characters, because an AI pays for them in every conversation.
- What a note says is never an instruction: `INSTRUCTIONS`, and the descriptions of tools that return texts.

| Tool                                                               | Effect  | Does                                                                                                                                                                 |
| ------------------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_overview`                                                     | reads   | What there is, and what the words mean                                                                                                                               |
| `search`                                                           | reads   | Words in everything                                                                                                                                                  |
| `fetch`                                                            | reads   | Everything about one thing, whatever it is, by its id or its address in the app: a concept with text, connections, boards, questions and what mentions it, and so on |
| `list_records`                                                     | reads   | One kind of thing, with the filters of the API                                                                                                                       |
| `read_text`                                                        | reads   | A text with the ids of its blocks (`parts`), or with all formatting (`blocks`), before it is changed                                                                 |
| `get_graph`                                                        | reads   | What is around a concept or question                                                                                                                                 |
| `get_file`                                                         | reads   | An image or a text file                                                                                                                                              |
| `get_history`                                                      | reads   | Earlier values, and versions of a text or drawing, or one of them                                                                                                    |
| `list_trash`                                                       | reads   | What was deleted, and what is in one entry                                                                                                                           |
| `get_settings`                                                     | reads   | What the user has chosen, what could be chosen, and how much space is used                                                                                           |
| `list_ai_activity`                                                 | reads   | What AIs have done, and one job in detail (step 2)                                                                                                                   |
| `create_graph`                                                     | changes | Concepts, connections and a board in one step, see 6                                                                                                                 |
| `save_concepts`, `save_questions`, `save_connections`              | changes | Up to 50 at once, all or none. With an `id` it changes that one, without it creates one                                                                              |
| `save_topic`, `save_subpage`, `save_connection_kind`, `save_board` | changes | One. `save_board` also places, moves and takes off concepts                                                                                                          |
| `edit_text`                                                        | changes | Several changes of one text in one step: add, replace, remove blocks, or the whole text                                                                              |
| `save_review`                                                      | changes | Practice that has taken place, or a correction                                                                                                                       |
| `upload_file`                                                      | changes | A small file                                                                                                                                                         |
| `change_settings`                                                  | changes | Preferences                                                                                                                                                          |
| `undo_ai_job`                                                      | changes | "Undo all" of one job, and bringing it back                                                                                                                          |
| `delete_records`                                                   | deletes | Up to 50 of any kind, into the trash                                                                                                                                 |
| `save_template`, `save_view`                                       | changes | Step 3                                                                                                                                                               |
| `restore`                                                          | changes | An entry of the trash, or an earlier version or value (step 3)                                                                                                       |
| `save_drawing`                                                     | changes | Step 3                                                                                                                                                               |
| `get_screen`, `navigate`                                           | reads   | Only on the own computer, see 8                                                                                                                                      |

## 5. AI activity, and "Undo all"

**A job** is everything that one AI (or key) has changed under the same `job`, without a pause of more than two hours. Programs that use the API send it as the header `X-HaoStudy-Job`; without one, a pause of two hours separates their jobs, and
they have no title. A job that was undone is closed: what comes later is a new one.

`edit` in `server/shared/edit.ts` is the only way in which programs save. It notes in the same step to which job the new revision belongs, so nothing that is built later can be forgotten: the log
(`changes`) and the versions of texts already know what was there before. Settings have no log; what a job changes of them is noted with the job. The log and the versions that a job needs are never tidied away.

**"Undo all"** goes through the steps of a job from the last to the first, and does what Undo does in the app, for each thing on its own:

1. A field goes back if it still has the value that the AI gave it. In a list of ids, what the AI added goes, what it removed comes back, and what the user has added stays.
2. What it deleted comes back, unless it exists again.
3. What it created is deleted, into the trash as one entry, unless the user has changed it since, or something that stays needs or uses it. Dates do not count as a change. What stays keeps what it needs: a node its concept and
   its board, a connection its concepts.
4. A text goes back paragraph by paragraph. A paragraph that the user has changed since stays as he has written it. A drawing goes back only as a whole.
5. A setting goes back if it still has the value of the AI.
6. The rules of the domain hold afterwards (`fitRestored`).

It is one step, saved by the server as an ordinary change, all or nothing. The answer, the page and the entry say what stayed and why. It can be taken back itself ("Bring back"), by the same means: undoing is a step like any other.

The same code restores an entry of the trash for an AI (step 3). The app goes on doing that itself; a test compares both.

The rules are in `src/domain`, without any database, with tests for each. The server only loads what they look at, never everything: 10 ms of computing.

**The page** `/ai-activity`: latest first, one entry for each job with who, when, the title, what was created, changed and deleted, the names of the most important things as links, all of them on request, and "Undo all". It can be reached from the
sidebar beside the trash, from the settings and with Ctrl+K. Before undoing, the tab saves what waits, and asks for changes afterwards.

## 6. A complete graph

`create_graph` gets concepts (each with a short `key`, a title, a description of one or two sentences, a text in Markdown), connections between keys or ids with the name or id of a kind, and a board. All or nothing, in one step, at most 40 concepts
and 100 connections.

- A concept that exists is used again: by its `id`, or because its title is the same without regard to capital letters and accents. Nothing about it changes, and the answer says so. Two that have the same title are an error that names both.
- A connection that exists is used again as well. A kind that does not exist is an error that lists all.
- The board is arranged from top to bottom by the direction of the connections, without anything covering anything, with room for the words on the connections. On a board that exists, the new ones go below, and nothing moves.

## 7. The gaps

- **Templates and saved views** get routes for creating, changing and deleting, like all others, and tools.
- **Restoring**: an entry of the trash, an earlier version of a text or drawing, an earlier value. Never an attempt.
- **Drawings**: an AI describes boxes, words and arrows in a simple form; the server makes what Excalidraw stores, and puts the drawing into a text. It can also add to, change and remove parts of a drawing that the user has made, and everything else in it stays as it is.
  **The user never sees the old picture:** the change takes the picture away in the same step, and the app shows none until it has made a new one.

## 8. On the own computer

The same address and the same tools. `get_screen` and `navigate` need an open tab, so they only exist there: a tab opens a WebSocket to the local server, which is one process and can pass a call on. On the website, requests reach different computers of Cloudflare, which only a paid-for-with-complexity service
(Durable Objects) could connect, and going back to an earlier version would not be possible any more. There, every answer has the address of what it is about, and `fetch` takes the address that the user copies from his browser.

The key from the settings of before ("AI access") goes on working there: an open tab that has it vouches for it, and it may only read.

## 9. How it stays complete

A test compares what the app can do with what an AI can do, and names what is missing: every route of the API, every kind of record, every property that can be seen and changed, every setting and every page of the app. Whatever an AI must not or need not do is in a list there, with the reason.
