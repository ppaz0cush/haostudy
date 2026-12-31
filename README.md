# HaoStudy

A personal workspace for technical knowledge and interview preparation: concepts with rich documents, visual boards,
exploration of connections, a question database with hidden answers, and practice sessions.

It belongs to one person. A small server with a password keeps everything, either on your computer or
[published](docs/deployment.md) on Cloudflare's free plan, for several computers.

## Start on a new computer

Needs Git and [Node.js](https://nodejs.org) 24.15 or newer, but not 25, on Linux or in Windows with
[WSL](https://learn.microsoft.com/windows/wsl/install). The Node.js that Ubuntu installs by itself is too old (`node --version`).

```bash
git clone https://github.com/ppaz0cush/haostudy.git
cd haostudy
npm ci
npm start          # http://localhost:5180, until Ctrl+C
```

At the first opening, the app asks for a new password and where your data comes from: a backup, nothing, or demo content.

- **Together with Windows:** double-click `tools/windows/Start with Windows.cmd` once ([where it is](docs/maintenance.md#starting-the-app)). From then on the
  app is always there, without a window. `Do not start with Windows.cmd` takes it back. `HaoStudy.cmd` starts it only for now, in a window.
- **A window of its own:** in Edge or Chrome, open the app and choose _Install HaoStudy_, the icon at the right end of the address bar. It is then in the
  start menu of Windows, with its own icon in the taskbar. The app has to be running, as before.
- **With the history of your texts:** `npm run tool -- restore <backup>.zip` before `npm start`.
- **Update:** the app says when there is a new version, shows what is new, and uses it when you click _Update_ (Settings, _Updates_). You can go on
  writing meanwhile, and go back afterwards. Agents can work in the folder at any time: only what is committed on `main` ever opens your data.

## Your data

It is in the folder `~/.haostudy`, outside of the project. While the app runs, it makes a backup every day. **A copy on another disk
is up to you:** Settings, _Data and backup_, _Second folder_. [Backups](docs/backup.md) explains the rest.

Something is wrong, or the password is forgotten: `npm run tool -- health`, and [what to do](docs/maintenance.md#when-something-is-wrong).

## First steps

- `Ctrl K` finds everything. `?` lists all shortcuts. `C` creates a concept, `Q` a question.
- With the demo content, open the topic **Redis** under Revision for the complete example: fundamentals, boards, questions, practice.
- Type `/` in a document for headings, tables, code, drawings and diagrams. A diagram has several layers, and each of its boxes can have a note.
- _Outline_ and _View_, at the top of a concept, are for reading it. `Ctrl .` shows only one section.
- **Draft**, in the menu at the top of the sidebar, is a workspace for ideas in life, with boards first. _Clean up_ there takes away everything that is not High.
- **Wiki**, in the same menu, is a workspace for system design: long texts with their diagrams beside them, and nothing else.
- **Render**, also there, has pages of HTML, for example from an AI. Drop files there, and everybody who has their link can open them without a password. On your own computer, only you can.
- On a board, double-click to add a concept, drag from a dot at its edge to connect it, right-click for more.

## AI assistants

ChatGPT, Claude, Grok, Copilot and every other AI that speaks the Model Context Protocol can work with your HaoStudy. _Settings, AI access_ has the
address and shows who has access. [What they can do](docs/ai.md). Scripts use [the API](docs/api.md) with a key.

## Development

`npm ci` installs everything except the browser for the scenarios. Once on every computer, in a terminal of your own because it may ask for the
administrator's password: `npx playwright install --with-deps chromium`.

```bash
npm run dev        # http://localhost:5181 or the next free port, with data of its own
npm run check      # types, lint, format, boundaries, unused code, unit tests
npm run format     # corrects the format
npm run test:e2e   # scenarios in a real browser
npm run test:perf  # performance targets
npm run tool       # inspecting, backing up and repairing: docs/maintenance.md
```

AI agents and people start with [AGENTS.md](AGENTS.md). Current state: [docs/STATUS.md](docs/STATUS.md).
