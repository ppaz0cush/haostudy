# 0015 AIs connect with the server

**Context.** The user writes on the website, and wants every AI website and every AI in a terminal to work with it, for at least five years. AIs only reached
an open tab on his own computer ([0008](0008-ai-access.md)), or needed a key and a terminal ([0012](0012-one-api-for-assistants.md)). ChatGPT accepts no key.

**Decision.** The server speaks the open standard for AIs: the Model Context Protocol at one address, `/mcp`, and OAuth 2.1 for signing in, with everything that the
standard lets clients choose from. One list of tools calls the services of the API, on the website and on the own computer. An AI sees everything. It can also change
everything that the user can change in the app, when he lets it. Nothing needs his approval; instead, every change belongs to a job that he can take back at once.
Nothing in it is made for one company.

**Considered**

- _Going on through an open tab:_ no AI website reaches it, and a second list of tools.
- _A library for signing in (`@cloudflare/workers-oauth-provider`):_ needs another kind of store, where a permission that was taken away can still count for a minute,
  and keeps its own list of who has access. The part that we need is small, and an independent review has looked at it.
- _Storing the clients that register:_ strangers may do that, and could fill the database. What they register is written into their `client_id` instead.
- _Asking the user before each change:_ he decided against it. He would click it away, or not notice an AI that waits.
- _Reconstructing from the history what an AI did:_ it knows only what was before, and forgets after a while. So each job notes both.
- _Durable Objects, to reach an open tab on the website too:_ they cannot be taken back with an earlier version of the app. `get_screen` and `navigate` therefore exist only on
  the own computer; on the website, answers have addresses, and an AI understands the ones that the user sends.
- _Refusing with "403" what an AI may not do:_ the standard suggests it, but AIs would open the page for signing in again and again.

**Consequences.** Whoever has the password and is deceived can let a stranger's AI in: the page says so. What an AI reads goes to its provider. Texts in the notes can contain
instructions for an AI that may write; tools say what they do, nothing can be deleted for good, and everything can be taken back. Every new feature needs a tool,
and a test notices when it has none. 0008 no longer holds, and of 0012 only that the API answers every question about the data.
