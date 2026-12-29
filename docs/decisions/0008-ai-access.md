# 0008 AI access through the open tab

_Replaced by [0015](0015-ai-connection.md) on 2026-12-28: an AI asks the server, and no tab has to be open. Only on the own computer can it still see and move what is on the screen._

**Context.** The user wants AI assistants to read everything in the app: knowledge, settings, and what is on the screen. All data is
in the browser, where no other program can reach it.

**Decision.** The Vite server that serves the app also speaks the Model Context Protocol at `/mcp`. It keeps no data and no secret: it
passes every call through a WebSocket to an open tab, and the tab answers from its live state, including unsaved changes. Access is
off until the user switches it on. A tab names its random key when it connects, and a call only reaches tabs with the key of the
caller. Requests must come from this computer, carry the server's own name, and must not come from another website.

**Considered**

- _A real backend first:_ would work with the app closed, but is a project of its own. Only the way to the data would change then;
  the tools in `src/features/ai-access` stay.
- _A separate process or browser extension:_ one more thing to install, start and update.
- _Copying the data to the server:_ a second copy that is outdated or lost at some point.
- _Server-sent events instead of a WebSocket:_ browsers allow six of them per address, so many tabs would block the app.
- _The package `@modelcontextprotocol/sdk`:_ brings a complete web framework. Its successors `server` and `node` do the same with 13
  small packages. `ws` is the usual WebSocket server for Node.
- _Screenshots:_ a page cannot photograph itself. A library that draws the page again was tried and dropped, because tables came out
  empty. `get_screen` describes the page as text instead.

**Consequences.** The app must be open in a tab. The browser may suspend a tab that was hidden for long; then another one is asked,
or the assistant is told to have it opened. A tab that has begun is never replaced by another one, because the same thing could be
done twice. The server loads the packages for AI access when it starts, and runs without them if they do not work. Failures are
reported as results and never as "401", which makes some assistants look for a sign-in. What an assistant reads goes to its
provider, and the settings say so.
