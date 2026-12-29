# 0012 One implementation for programs and AI assistants

_Since 2026-12-28 an AI asks the server instead of a tab: [0015](0015-ai-connection.md). That every question about the data has one answer, for programs and AIs, still holds._

**Context.** An assistant can come in through an open tab (MCP, [0008](0008-ai-access.md)) or with a key through the API of the server
([0010](0010-server.md)). When 0008 was written there was no server, so the tab answered everything itself. Later, search, graph, overview
and the description of an item existed twice, with different names for the same things, and nothing compared them.

**Decision.** The API answers every question about the data. A tab saves what was typed a moment ago, asks the API and passes the answer on.
It answers on its own only what nobody else knows: the screen, the settings, navigation, and records as they are stored.

**Considered**

- _Dropping MCP:_ the user has asked for it, assistants without a terminal cannot use the API, and only a tab can say what is on the screen.
- _MCP on the server instead of in the tab:_ works without an open tab, but is another program to sign in to, and what it adds can be had with a
  key. Still possible: the services of the server know nothing about HTTP.

**Consequences.** A new question about the data is a route of the API first; both ways have it then. Assistants see what is saved, and are told when
something could not be saved. In 0008, "all data is in the browser" is no longer true. The rest of it still holds.
