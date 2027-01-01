# 0017 Only the user draws

_Until 2027-01-02, this decision took more from AIs than drawing: lines between concepts and their kinds, the status, "Missed", and changing what was practiced. The user has never given a reason for that. He decided: "Make sure mcp can do all things except drawing because it may slow". What was said here in
his name (that he learns by drawing, and that AIs should guide instead of help) is gone._

**Context.** An AI could do everything that the user can do in the app ([0015](0015-ai-connection.md)), also make a whole graph in one step, arrange boards and draw. That was the most
expensive thing that the server did: Cloudflare's free plan allows 10 ms of computing for a request, and arranging, fitting and routing shapes needed 2 to 5 ms at home, where the computers
of Cloudflare are three to four times slower.

**Decision.**

- _An AI can do everything that he can do, except draw,_ and only when he asks for it. The same goes for programs with a key. They make and change lines and their kinds, set the status, write "Missed", correct and take back results of practice, and change pages of Render.
- _Whatever is drawn, only he draws,_ in the app: knowledge graphs, mindmaps and Excalidraw. AIs and programs read all of it, completely. The only reason is the computing.
- _Bringing back how something was drawn is no drawing,_ and neither is taking a drawing off a page: nothing is arranged. So an AI can do both. A drawing never goes by accident: only when its own block is removed.
- _When he wants something drawn, an AI offers Mermaid_ ([documents](../../openspec/specs/documents/spec.md)). That is a text: nothing is arranged on the server, and nothing in it points to a concept.
- _By itself, an AI makes no line, sets no status and deletes nothing._ That is a question of manners and not of rights, so the instructions say it (`server/ai/instructions.ts`), and the server refuses nothing.
- _Everything belongs to a job that he can take back,_ also practice, and what it has done in Render.
- _The server cannot draw._ The code is gone instead of being switched off: about 4,000 lines that had to follow every version of Excalidraw. What Git has before this decision still works if the computing is no problem any more.

**Considered.**

- _Smaller limits for each call:_ an AI then makes more calls, and a graph of ordinary size still takes too long.
- _A switch in the settings:_ everything would have to be kept and tested for something that the free plan has no room for.
- _Letting an AI change practice only with a question to him in the app:_ he would click it away. He sees it in "AI activity", and takes it back there.

**Consequences.** A test makes sure that everything that he can do has a tool, and that the reason is written down for what has none (`server/ai/complete/exceptions.ts`). What needs his password stays his: letting somebody in, making something public, deleting for good, and replacing all data.

**One exception,** which he has asked for on 2026-12-30: in the copy of the app for development (`npm run dev`), an AI can draw, to try out the app. The tool `draw` is test code and uses what the tests draw with (`server/testing`). No build contains it, so neither the website nor the app on his computer has it.
