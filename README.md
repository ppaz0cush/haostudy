# HaoStudy

A personal workspace for technical knowledge and interview preparation: concepts with rich documents, visual boards,
exploration of connections, a question database with hidden answers, and practice sessions.

It belongs to one person. A small server with a password keeps everything, either on your computer or
[published](docs/deployment.md) on Cloudflare's free plan, for several computers.

## Start on a new computer

Needs Git and [Node.js](https://nodejs.org) 24.15 or newer, on Linux or in Windows with
[WSL](https://learn.microsoft.com/windows/wsl/install). The Node.js that Ubuntu installs by itself is too old (`node --version`).

```bash
git clone https://github.com/ppaz0cush/haostudy.git
cd haostudy
npm ci
npm start          # http://localhost:5180, until Ctrl+C
```

At the first opening, the app asks for a new password and where your data comes from: a backup, nothing, demo content, or what a version from
before December 2026 has stored in this browser. For that last one, use the same browser and address as before.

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
- With the demo content, open the topic **Redis** in the sidebar for the complete example: fundamentals, boards, questions, practice.
- Type `/` in a document for headings, tables, code, and drawings.
- On a board, double-click to add a concept, drag from a dot at its edge to connect it, right-click for more.

## AI assistants

- **Reading and changing your knowledge:** create a key under Settings, Account, and give it to the assistant with
  [this guide](docs/api.md).
- **Looking at the app together with you:** Settings, AI access lets an assistant on this computer read what is open and go to
  pages (MCP). It is off until you switch it on, and needs the app to be open in a tab.

## Development

`npm ci` installs everything except the browser for the scenarios. Once on every computer, in a terminal of your own because it may ask for the
administrator's password: `npx playwright install --with-deps chromium`.

```bash
npm run dev        # http://localhost:5181, with data of its own
npm run check      # types, lint, format, boundaries, unused code, unit tests
npm run test:e2e   # scenarios in a real browser
npm run test:perf  # performance targets
npm run tool       # inspecting, backing up and repairing: docs/maintenance.md
```

AI agents and people start with [AGENTS.md](AGENTS.md). Current state: [docs/STATUS.md](docs/STATUS.md).
