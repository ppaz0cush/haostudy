# HaoStudy

A personal workspace for technical knowledge and interview preparation: concepts with rich documents, visual boards,
exploration of connections, a question database with hidden answers, and practice sessions.

Everything is stored in your browser. There is no account, and the small server only delivers the app.

## Start

Requires Node.js 22.22 or newer.

```bash
npm install
npm start          # builds the app and serves it at http://localhost:5180
```

Always use this address: the browser keeps your data per address and port. The first start creates demo content; replace it
with an empty workspace, or restore a backup, under Settings, Data and backup.

## First steps

- `Ctrl K` finds everything. `?` lists all shortcuts. `C` creates a concept, `Q` a question.
- Open the topic **Redis** in the sidebar for the complete example: fundamentals, boards, questions, practice.
- Type `/` in a document for headings, tables, code, and drawings.
- On a board, double-click to add a concept, drag from a dot at its edge to connect it, right-click for more.

## AI assistants

Settings, AI access lets an assistant such as Copilot CLI or Claude Code read your knowledge and open pages in the app (MCP). It is
off until you switch it on, works only on this computer, and needs the app to be open in a tab.

## Development

```bash
npm run dev        # http://localhost:5181, separate data
npm run check      # types, lint, format, boundaries, unused code, unit tests
npm run test:e2e   # scenarios in a real browser
npm run test:perf  # performance targets
```

AI agents and people start with [AGENTS.md](AGENTS.md). Current state: [docs/STATUS.md](docs/STATUS.md).
