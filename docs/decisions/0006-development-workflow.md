# 0006 Specs, agent instructions, skills

_What it says about agent instructions and skills was replaced by [0014](0014-expectations.md) on 2026-12-26. A development server chooses a free port by itself now._

**Context.** Different AI agents maintain the project without shared memory. Documentation that is long or duplicated will be
wrong soon.

**Decision.** Every fact has one place:

| Question                         | Place                               |
| -------------------------------- | ----------------------------------- |
| How do I work here?              | `AGENTS.md`                         |
| Where are we, what is next?      | `docs/STATUS.md`, `docs/BACKLOG.md` |
| What does the app do?            | `openspec/specs`                    |
| How does this module work?       | its `README.md`                     |
| Why is it like this?             | `docs/decisions`                    |
| How do I do this recurring task? | `.agents/skills`                    |

**Evaluated tools**

- **OpenSpec:** adopted for the format and validation of specs. Its generated agent commands are not installed. The CLI is
  run with a pinned version through `npx`, because as a dependency it brings packages with known vulnerabilities.
- **AGENTS.md:** the canonical instructions. A file for Claude Code and a setting for Gemini only point to it.
- **Agent Skills:** short ones for tasks that are easy to get wrong. Claude Code looks for them only in `.claude/skills`, so
  that folder contains a link to each. Copilot CLI and Gemini CLI read `.agents/skills` themselves.
- **Git hook** in `.githooks`: runs the quick checks (`npm run check:quick`) before every commit and merge, and since 2027-01-02 no test any more, because agents waited for them too often, so that it does not depend on anybody
  remembering it. `npm install` switches it on with one Git setting, which does not justify a dependency such as Husky.
- **Superpowers:** not installed. Its useful parts (test first, verify before claiming success) are rules in `AGENTS.md`; the rest
  duplicates OpenSpec.
- **Context7:** optional for the agent, nothing to install here. Several libraries ship their documentation in `node_modules`,
  which always matches the installed version.
- **Playwright Test:** regression and performance tests. For looking at the app, a short script using the same library replaces
  the separate Playwright CLI.
- **Git worktrees:** fine for independent work, for example content. Give each worktree its own
  `PORT` for the development server.

**Consequences.** Documentation is part of a change, not an afterthought: behavior changes its spec, structure changes the module
README, progress changes the status.
