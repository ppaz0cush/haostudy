# Add the backend

## Why

All knowledge lives in one browser on one computer. The user wants to work on several computers, sign in with a password,
and be sure that years of notes survive every change of software, for 0 USD a month.

## What changes

- A server (Cloudflare Worker, D1, R2) becomes the only place where data is stored. The browser keeps unsaved changes
  until they arrive.
- Signing in with a password. No user names, no registration, no roles.
- Changes from other tabs and computers appear on their own. Nobody overwrites anybody.
- Earlier versions of documents, and a trash for everything that is deleted.
- An explicit import of what this browser has stored so far. The original stays.
- A documented API and maintenance tools for AI agents: inspect, back up, verify, restore, migrate.
- Everything runs locally in the same runtime. Production needs the user's approval.

## What stays

The look, the wording and the behavior of every existing screen. Features do not notice where data is stored.

## Out of scope

Spaced repetition, AI inside the app, a remote MCP server, working offline, several users, phones, moving Notion data.

## Decisions

[design.md](design.md) explains how it works and why. [tasks.md](tasks.md) is the checklist and shows the progress.
