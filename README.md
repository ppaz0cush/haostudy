# HaoStudy

A personal workspace for technical knowledge and interview preparation. Everything is a concept with a page: an idea, a question, a wiki. Topics and fields say what it is about, folders and table views find it,
knowledge graphs, mindmaps and drawings show how it fits together, and every table can be practiced.

It belongs to one person, who uses it in the browser: a small server with a password keeps everything, [published](docs/deployment.md) on Cloudflare's free plan, for several computers. In Edge or Chrome, _Install HaoStudy_ at the right end
of the address bar gives it a window of its own.

## First steps

- _Settings, How it works_ has the words of the app in one picture, and what one forgets: signs, rules and ways.
- An empty table offers example content. `Ctrl K` finds everything. `?` lists all shortcuts. `C` creates a concept, `Q` a question.
- The left side has folders, and each folder has table views as tabs. They only show concepts and hold none.
- Type `/` on a page for headings, tables, code and drawings. Select words and press `Ctrl Alt M` for a note on them.
- _+ New, Knowledge graph_ begins with a drawing: double-click for a node, `Tab` for the next one, and "Point to a concept" (`C`) when it is worth it: one that exists, or a new one.
- _Practice_ is a button on every table view: answer in your mind, look at the page, rate yourself.
- **Life**, in the menu at the top left, is a second workspace for everything else. It shares nothing with **Tech**.
- **Render**, also there, has pages of HTML, for example from an AI. Drop files there. Only you can open them, until you make one public: then everybody who has its link can, without a password.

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

## License

[GPL-3.0](LICENSE): everybody may use, change and pass on this program, if others get it with its source and under the same license ([why](docs/decisions/0029-columns.md)).
