# HaoStudy

A personal workspace for technical knowledge and interview preparation: concepts with rich documents, visual boards,
exploration of connections, a question database with hidden answers, and practice sessions.

It belongs to one person, who uses it in the browser: a small server with a password keeps everything, [published](docs/deployment.md) on Cloudflare's free plan, for several computers. In Edge or Chrome, _Install HaoStudy_ at the right end
of the address bar gives it a window of its own.

## First steps

- `Ctrl K` finds everything. `?` lists all shortcuts. `C` creates a concept, `Q` a question.
- With the demo content, open the topic **Redis** under Revision for the complete example: fundamentals, boards, questions, practice.
- Type `/` in a document for headings, tables, code, drawings and diagrams. A diagram has several layers, and each of its boxes can have a note.
- _Outline_ and _View_, at the top of a concept, are for reading it. `Ctrl .` shows only one section.
- **Draft**, in the menu at the top of the sidebar, is a workspace for ideas in life, with boards first. _Clean up_ there takes away everything that is not High.
- **Wiki**, in the same menu, is a workspace for system design: long texts with their diagrams beside them, and nothing else.
- **Render**, also there, has pages of HTML, for example from an AI. Drop files there, and everybody who has their link can open them without a password.
- On a board, double-click to add a concept, drag from a dot at its edge to connect it, right-click for more.

## AI assistants

ChatGPT, Claude, Grok, Copilot and every other AI that speaks the Model Context Protocol can work with your HaoStudy. _Settings, AI access_ has the
address and shows who has access. [What they can do](docs/ai.md). Scripts use [the API](docs/api.md) with a key.

## Development

Needs Git and [Node.js](https://nodejs.org) 24.15 or newer, but not 25, on Linux or in Windows with [WSL](https://learn.microsoft.com/windows/wsl/install). The Node.js that Ubuntu installs by itself is too old (`node --version`).

`npm ci` installs everything except the browser for the scenarios. Once on every computer, in a terminal of your own because it may ask for the
administrator's password: `npx playwright install --with-deps chromium`.

```bash
npm run dev        # http://localhost:5181 or the next free port, with data of its own
npm run check      # types, lint, format, boundaries, unused code, unit tests
npm run format     # corrects the format
npm run test:e2e   # scenarios in a real browser
npm run test:perf  # performance targets
npm start -- --data <folder>   # the app as it is built for the website, with data of its own
npm run tool       # looking into data, backing it up and comparing it: docs/maintenance.md
```

AI agents and people start with [AGENTS.md](AGENTS.md). Current state: [docs/STATUS.md](docs/STATUS.md).
