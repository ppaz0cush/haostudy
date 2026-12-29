# 0014 Agents get expectations, not instructions

_Since 2026-12-30 nobody has to tell Gemini CLI: `.gemini/settings.json` names `AGENTS.md`. What Copilot's notes said about the project is in the documents for everybody, and the notes only point there._

**Context.** Any AI agent should be able to take over the project. Agents get stronger every few months, and instructions that helped an earlier one
hold a later one back. There were ten guides for recurring tasks, a page of rules, links to them for Claude Code, and a setting for Gemini. On
2026-12-26 the user asked to write down what he expects, and to let the agents decide how they get there.

**Decision.**

- `AGENTS.md` says what has to be true for the user, when a change is finished, and what nobody can guess. It is the only file for agents. Copilot, Claude Code
  (when there is no file named after it), Codex and Cursor read it by themselves. Gemini CLI has to be told once.
- Documents contain facts and expected results. Steps are only written down where a person has to follow them, such as the user in
  [deployment.md](../deployment.md).
- What must not depend on anybody's insight is a check: the boundaries between modules, migrations, old backups, unused code. An agent may change a check
  when it knows better, but cannot overlook it.
- Copilot looks after the project at present and keeps notes in `.github/skills`. No other document may need them, which a test ensures.

**Considered.**

- _Guides for everybody, as before:_ 6,700 words that were wrong as soon as the code changed, and that every agent had to read before it could think.
- _No notes at all:_ Copilot would find out the same things again in every session, for example which places no test reports after a change of the data.

**Consequences.** This replaces what [0006](0006-development-workflow.md) says about agent instructions and skills. A result that somebody expects and that is not
written down will be missed, so it belongs into `AGENTS.md`, [ux.md](../ux.md), [database.md](../database.md) or the specs.
