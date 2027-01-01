# 0017 Only the user draws

_Since January 2027 this goes for drawings on pages and for lines, and the status is his as well ([0025](0025-everything-is-a-concept.md)). There are no boards any more._

_Corrected on 2027-01-01: this page also said that he learns by drawing, and that he does not want an AI to draw. He has never given these reasons. The only one is that arranging shapes costs too much computing for the free plan of Cloudflare._

**Context.** An AI could do everything that the user can do in the app ([0015](0015-ai-connection.md)), also make a whole graph in one step, arrange boards and draw. That was the most
expensive thing that the server did: Cloudflare's free plan allows 10 ms of computing for a request, and arranging, fitting and routing shapes needed 2 to 5 ms at home, where the computers
of Cloudflare are three to four times slower. He decided on 2026-12-29 that AIs see and guide.

**Decision.**

- _Whatever is drawn, only he draws, in the app:_ boards that are new, the concepts on them with their places, frames, drawings, and the connections between concepts. AIs and programs with a
  key read all of it, completely.
- _What is said about a board is no drawing._ An AI can change its name, description, priority, topics and pages, and put it into the trash. The same goes for the kinds of
  connections, but not for a single connection.
- _The server cannot draw any more._ The code is gone instead of being switched off: about 4,000 lines that had to follow every version of Excalidraw. What Git has before this decision still works
  if the computing is no problem any more.
- _Every AI is told to be his tutor:_ to read what is there and to say what is missing, what does not fit, and what he could draw or connect next (`server/ai/instructions.ts`).
- _An AI that still knows the old tools gets the reason_ (`server/ai/tools/gone.ts`), because ChatGPT keeps the list from the day of connecting.
- _What AIs drew before can still be undone,_ and an AI can still bring back an earlier version of a drawing or a board from the trash when he asks for it: that is no drawing either.

**Considered.**

- _Smaller limits for each call:_ an AI then makes more calls, and a graph of ordinary size still takes too long.
- _A switch in the settings:_ everything would have to be kept and tested for something that the free plan has no room for.
- _Letting AIs connect concepts, which costs little:_ he has decided that the lines are his as well.

**Consequences.** 0015 holds, except that an AI cannot change what is drawn. A test makes sure that everything else he can do has a tool, and that the reason is written down for what has none
(`server/ai/complete/exceptions.ts`).

**Since 2027-01-01** an AI can write a diagram in Mermaid on a page, and is told to offer that when he wants something drawn ([documents](../../openspec/specs/documents/spec.md)). That is a text: nothing is arranged on the server, and
nothing in it points to a concept.

**Since 2026-12-30** there is one exception, which he has asked for: in the copy of the app for development (`npm run dev`), an AI can draw, to try out the app. The tool `draw`
is test code and uses what the tests draw with (`server/testing`). No build contains it, so neither the website nor the app on his computer has it.
