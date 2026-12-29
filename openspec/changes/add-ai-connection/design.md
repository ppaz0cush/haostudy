# Design

**Since 2026-12-29, no AI draws any more** ([decision 0017](../../../docs/decisions/0017-only-the-user-draws.md)). What this says about graphs, boards and drawings is history.

How it is built belongs into the READMEs of `server/ai`, `server/connect` and `server/activity` once it exists. This says what was decided before.

## 1. Addresses

| Address                                                                                       | For                                                                                    |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `/mcp`                                                                                        | All AIs, by the Model Context Protocol. `POST` only. Also takes a key                  |
| `/connect`                                                                                    | The page of the app on which the user lets an AI in: the "authorization endpoint"      |
| `/oauth/register`, `/oauth/token`, `/oauth/revoke`                                            | What an AI asks for itself: a name, tokens, the end                                    |
| `/.well-known/oauth-protected-resource`, the same with `/mcp`, `…/oauth-authorization-server` | How an AI finds all of this. Everything else below `/.well-known` is 404, not the page |

- Without a valid token, `/mcp` answers 401 with `WWW-Authenticate` to every method, before it looks at anything else. ChatGPT and Claude begin the sign-in only then.
- That answer names no scopes. With them, Copilot CLI compares what it has with what is named there, and opens the browser every hour for whoever may only read (tried on 2026-12-27).
- The library of the protocol's authors answers (`@modelcontextprotocol/server`), the version of 2026-07-28 and those before, without sessions. It costs 0.2 to 0.5 ms here.
- Other origins may ask on the website (`server/http/cross-origin.ts`), because cookies count for nothing at these addresses. On the own computer they may not.
- The page `/connect` needs `Cross-Origin-Opener-Policy: unsafe-none`. ChatGPT and Claude open it in a small window and wait for that. With the policy of all other pages, the
  browser would cut the connection between both, and the AI would believe that the user has closed the window. The server sets it (`sendPage`), because a rule for `/connect` in `public/_headers`
  would never apply: the page is the file of `/`.

## 2. Letting an AI in

OAuth 2.1 with PKCE (S256), as the standard asks for: an authorization code, short access tokens, refresh tokens that change. No library: the usual one for Cloudflare needs
another store (KV), where changes take up to a minute to be seen everywhere, and brings its own list of who has access.

**Who asks.** There is no table of clients, so a stranger can store nothing.

- _Client ID metadata document:_ the `client_id` is an `https` address with a path. The server fetches it **only after the password was right**, once, for the approval. Rules: `https`,
  no port but 443, no user name, no fragment, a public host name with a dot (no IP address, no `localhost`, `.local`, `.internal`, `.home.arpa`, `.test`…), no redirects, five seconds, 64 KB, JSON. Its `client_id` has to be
  the address itself. It has to accept that nobody proves who the client is (`none` in `token_endpoint_auth_methods_supported`, or `token_endpoint_auth_method` is `none` or missing).
  ChatGPT names both `none` and `private_key_jwt`, and takes `none` because we offer only that.
  When it cannot be loaded at all (no answer, or a status that is not 200), the AI counts as one that has registered itself: it is let in only when the way back leads to exactly the host of its `client_id`, or to this computer.
  That is not a rare case: the host of ChatGPT refuses every server that runs on Cloudflare. A document that can be read and does not fit is always refused.
- _Dynamic registration_ (RFC 7591): `POST /oauth/register` checks what it gets and returns it as the `client_id`, encoded, as RFC 7591 allows (stateless). Nothing is stored or fetched, and
  everything is checked again at `/connect`. A signature would protect nothing, because everybody may register whatever he likes. Always `token_endpoint_auth_method: none`.
- _Where it leads back to:_ `https`, or `http` to `localhost`, `127.0.0.1` and `[::1]`, without a user name and without a fragment. It has to be one that the client has named, exactly, only that the port does not
  matter for the own computer (RFC 8252; Claude Code and Copilot CLI choose a new one each time).
- What is sent is measured before it is read: a request to these addresses is small.

**The page.** Without loading the workspace. It says who asks, as far as somebody else than the client vouches for it: the **host** of a metadata document, and for a client that has registered itself, the host
that the browser goes back to. What the client calls itself comes second. It also says where the browser goes afterwards when that is another host, and warns when it is a program on this computer, which cannot
prove who it is. Then a choice, "Read only" (chosen at first) or "Read and write", the password, "Connect", and "Cancel". The password is asked for even when the browser is signed in, as for a new key.

- _"Continue only if you have just started this yourself."_ Somebody could send the user a link that connects **their** ChatGPT with his notes, and everything else on the page would be true.
- It never leads anywhere by itself: an address that is wrong gets an explanation. "Cancel" leads back only to the host of the client itself or to this computer. Whether a metadata document names another address is known
  only after the password, so otherwise it says that the window can be closed.
- Every answer that goes back has `state` and `iss`, also the one of "Cancel" (`access_denied`).
- In both themes, with password managers, and in a small window (480 × 640).

**What is stored.** One row in `sessions` for each AI that was let in (`kind = 'ai'`, name, permission, `client_id`, `address`), and hashes of its tokens in `ai_tokens` (`0009_ai_connections.sql`).

| Token   | Begins with | Valid                                                                                                                                                                                       |
| ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code    | `hsc_`      | 5 minutes, once. A second use ends the connection                                                                                                                                           |
| Access  | `hsa_`      | 1 hour, only at `/mcp`                                                                                                                                                                      |
| Refresh | `hsr_`      | 90 days after it was made, once. The same one again within a day gets new ones as well: the answer was lost, or several processes of one CLI use what they have stored. Later it is refused |

Tried with Copilot CLI: five processes with one sign-in, all renewing at the same moment, twice. Each new process renews once, so the limit for renewals of one connection is 100 an hour. It is there so that a client that repeats
itself cannot use up the writes of a day. What has expired is deleted when a connection is renewed.
The row expires with its latest refresh token, so an AI that is used stays connected, and one that is not disappears from the list. Every answer to an AI names the scope that it has: `read`, or `read write`.
AIs and keys stay when the password is changed. The page for that says so, and where to disconnect them.

## 3. Who may do what

- `permission` is `read` or `write`, for keys and AIs. It is read with every request, so a change counts from the next one.
- **One place for each way in.** `requireSession` refuses everything but reading to whoever may only read, and `server/ai/mcp.ts` every tool that does more than read. A new route or tool is safe
  without anybody thinking of it.
- An AI sees all tools, also when it may only read, and is told why one of them did nothing. ChatGPT keeps the list from the day of connecting, so a permission that is changed later would not work otherwise. Not `403`
  with `insufficient_scope`, which the standard suggests: it would open the page for signing in, again and again, for something that the user has decided.
- `requireBrowser` guards what only the user may do. There is no tool for any of it.
- What the user has practiced can be read, and practice that takes place now can be recorded. What is past is only corrected by himself, and by keys that are older than this rule (`requireOwnPractice`).
- After going back to the version before, AIs and keys that may only read are refused there, because it does not know their `kind`. They work again when the newer version is back.

## 4. The form of the tools

One list in `server/ai/tools`, for the website and the own computer. A tool calls the services of the API directly, with the schemas of the API, so what a field means is written once.

- **Flat inputs.** No references, no recursion, no choice between objects: Gemini and others do not understand them. Names as in the API (`topicIds`).
- `effect` is `reads`, `changes` or `deletes`, and becomes `readOnlyHint` and `destructiveHint`.
- Whatever changes something is made with `defineChange`. It gets the input `job` without thinking of it, saves with `editor`, and its answer names the id of the job. See 5.
- Answers are JSON in one text. `search` and `fetch` also have the form that ChatGPT needs for company knowledge and research (`results` with `id`, `title`, `url`; and `id`, `title`, `text`, `url`, `metadata`). Every answer about
  something that has a page contains its `url`: that replaces opening pages, for which a tab is needed.
- **Sizes.** An answer has at most 40,000 characters: lists are pages, and a long text comes in parts. Claude moves longer answers out of the conversation. A description has at most 2,000 characters, because some AIs cut it off there,
  and all of them together less than 80,000, because an AI pays for them in every conversation.
- **What an AI has seen stays.** ChatGPT reads the list of tools once, and again only when the user presses "Refresh" there. So the name of a tool and its inputs stay, and nothing that is new becomes required. A file has what was
  published (`server/ai/published-tools.json`), and a test compares.
- **Nothing is replaced unseen.** Whoever replaces or removes a block, a description, a note or a list sends the `version` that he has read. A change sent without one gets none back, so that it cannot be used for the next.
- **No address of a stranger is loaded.** An image, video or file with an address outside of the app becomes a link when an AI writes it, unless exactly this one is in the text already: opening the text would tell that
  server something.
- When the answer to a call that creates something got lost, an AI repeats it. The same call within ten minutes gets the same answer, as long as what it created is still there.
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
| `record_practice`                                                  | changes | How well the user has just answered questions. Nothing from the past                                                                                                 |
| `upload_file`                                                      | changes | A small file                                                                                                                                                         |
| `change_settings`                                                  | changes | Preferences                                                                                                                                                          |
| `undo_ai_job`                                                      | changes | "Undo all" of one job, and bringing it back                                                                                                                          |
| `delete_records`                                                   | deletes | Up to 50 of any kind but practice, into the trash. A question takes its practice with it, and brings it back                                                         |
| `save_template`, `save_view`                                       | changes | Step 3                                                                                                                                                               |
| `restore`                                                          | changes | An entry of the trash, or an earlier version or value (step 3)                                                                                                       |
| `save_drawing`                                                     | changes | Step 3                                                                                                                                                               |
| `get_screen`, `navigate`                                           | reads   | Only on the own computer, see 8                                                                                                                                      |

## 5. AI activity, and "Undo all"

**A job** is what one AI (or key) has changed for one thing that the user has asked for. The AI names it (`job`): in words, or with the id from the answer before. The same words from the same AI belong together as long as
there is no pause of more than two hours. Programs that use the API send it as the header `X-HaoStudy-Job`; without one, only the pause separates their jobs, and they have no title. A job that was undone is closed: what comes
later is a new one. Two requests at the same moment find the same job: its id follows from who, the words, and how many such jobs there were.

**What is noted.** `edit` in `server/shared/edit.ts` is the only way in which programs save records, so it notes every change with its job in the same step, and nothing that is built later can be forgotten. Changing settings notes it as well.
For each record there is **what it was before and what the job made of it**, in a table of its own (`ai_changes`). The log knows only what was before, and forgets, so it could not tell what is from the AI and what from the user.

- A record is noted as JSON. A text or drawing is noted by the numbers of its two versions, which are then never thinned out.
- When a job changes something again and nobody else has in between, the note is continued: it keeps the first "before". Otherwise there is another one.
- What is deleted for good disappears here too. Notes of jobs are kept for a year: then the job is still listed, without "Undo all". The free plan has room for 500 MB.
- The tables belong to a workspace, name the AI themselves because it can be disconnected, and refer to nothing. They are part of `WORKSPACE_TABLES` and of every copy of the database.

**"Undo all"** goes through the notes of a job from the last to the first:

1. **Fields.** A field goes back if it still has the value that the AI gave it. In a list of ids, what the AI added goes, what it removed comes back, and what the user has added stays. The place of something on a board is one value,
   not two.
2. **What it deleted** comes back, unless it exists again.
3. **What it created** is deleted, as one entry of the trash, unless the user has worked on it since, or something that stays refers to it: his connection, his place on a board, his question, a mention in his text. So whatever stays keeps what it
   needs. A record was worked on when a field is different, **or its text, or a drawing in it**. Dates are nothing. On a board that the same job created, where something is and what it looks like is nothing either: the user has only
   arranged what he does not want.
4. **Texts** go back block by block, by a rule of their own, because merging as two computers do would bring back both versions. What the AI added and nobody has touched goes; what it changed goes back if it is still as the AI left it; what it removed comes
   back to its place; what the user has written stays, once. A block is the outermost one: a toggle with everything in it. That a concept has a text at all is not taken back, only what is in it, so
   nothing of the user can end up belonging to nothing. Undo never deletes a text, drawing or file, because the trash could not bring it back.
   At the end the words are compared: if some of his would be missing, because an AI had split, joined or moved his paragraphs, what has them stays, or returns beside it, and is named.
5. **A drawing** goes back only as a whole, without its picture, until the app has made a new one.
6. **Practice** is taken back as in the app (`removeReview`), so that counts and dates of the question are right.
7. **A setting** goes back if it still has the value of the AI.
8. The rules of the domain hold afterwards (`fitRestored`).

It is one step, saved by the server as an ordinary change. A job that is too large for the time of one request is taken back in several, each of them complete, and the page and the AI go on until nothing is left.

**What stays** is named with its reason: changed since, needed by something, changed by another job (which one), or an earlier version is missing. The job then says "partly undone" and keeps "Undo the rest": it helps after the other job was undone.
**"Bring back"** takes the undoing back by the same means, with the notes that it has made itself.

**Who may do it.** The user everything. An AI or a key that may write as well when he asks for it, also for the jobs of others, with two exceptions: a job that has recorded practice, and bringing back what he has undone himself. The job
says who it was, and comes first in the list then.

The rules are in `src/domain`, without any database, with tests for each. What Undo in the app and "Undo all" have in common exists once (`src/data/revert.ts` moves there). The server only loads what they look at, never everything: 10 ms of computing. What nobody has
touched since is recognized by its revision, without reading it.

The same code restores an entry of the trash for an AI (step 3). The app goes on doing that itself; a test compares both.

**The page** `/ai-activity`: latest first, one entry for each job with who, when, the title, what was created, changed and deleted, the names of the most important things as links, all of them on request, and "Undo all". It can be reached from the
sidebar beside the trash, from the settings and with Ctrl+K. Before undoing, the tab saves what waits, and asks for changes afterwards.

## 6. A complete graph

`create_graph` gets concepts (each with a short `key`, a title, a description of one or two sentences, a text in Markdown), connections between keys or ids with the name or id of a kind, and a board. All or nothing, in one step, at most 20 concepts,
40 connections, and 30,000 characters in all texts: more needs too much computing for one request of the free plan. A larger graph takes several calls with the same board.

- A concept that exists is used again: by its `id`, or because its title is the same without regard to capital letters. Accents count: "bán" and "bạn" are two concepts. Nothing about it changes, and the answer says so. Two that have the same title are an error that names both.
- A connection that exists is used again as well. A kind that does not exist is an error that lists all.
- The board is arranged from top to bottom by the direction of the connections, without anything covering anything, with room for the words on the connections. On a board that exists, the new ones go below, and nothing moves. The layout is a simple one of our own in `src/domain`:
  the library of the app (dagre) needs 15 ms here, and four times that at Cloudflare.
- The search prepares texts when it is used the next time (`server/search/texts.ts`). It has to do that in portions and keep what it has done, because 40 long texts take more than a request may.

## 7. The gaps

- **Templates and saved views** get routes for creating, changing and deleting, like all others, and tools.
- **Restoring**: an entry of the trash, an earlier version of a text or drawing, an earlier value. Never practice alone.
- **Drawings**: an AI describes boxes, words and arrows in a simple form; the server makes what Excalidraw stores, and puts the drawing into a text. It can also add to, change and remove parts of a drawing that the user has made, and everything else in it stays as it is.
  **The user never sees the old picture:** the change takes the picture away in the same step, and the app shows none until it has made a new one. The app has to tie the address of a picture to its file (`usePicture`), or it would show the old one for a moment.

## 8. On the own computer

The same address, the same sign-in and the same tools. `get_screen` and `navigate` need an open tab, so they only exist there, from step 1 on: a tab connects with the local server, which is one process and can pass a call on. On the website, requests reach different computers of
Cloudflare, which only a service with a price in complexity (Durable Objects) could connect, and going back to an earlier version would not be possible any more. There, every answer has the address of what it is about, and `fetch` takes the
address that the user copies from his browser.

The switch and the key of before ("AI access" on this computer) go: nothing on the computer uses them, and one way to connect is enough.

## 9. How it stays complete

A test compares what the app can do with what an AI can do, and names what is missing: every route of the API, every operation of the domain (`src/domain/operations`), every kind of record, every property that can be seen and changed, every setting and every page of the app.
Whatever an AI must not or need not do is in a list there, with the reason. `AGENTS.md` says it as well.
