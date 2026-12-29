# 0016 Merging publishes, and there is no backup every night

**Context.** A finished change was merged into `main`, checked there, and then waited until somebody published it by command. The user expected that merging was
enough. A backup every night was prepared, never switched on, and every agent asked him about it again. He decided both on 2026-12-29.

**Decision.**

- _What passes on `main` is published by GitHub, without a question._ The checks decide, and a rule at GitHub lets nothing into `main` that has not passed.
- _Only the newest commit is published._ The checks of an earlier one can end later, and would bring the website back to it.
- _The database is copied before, as always._ Nobody closes the app for a release that he does not know of, so the copy is repeated until nothing was saved meanwhile.
- _No backup every night._ Cloudflare goes back to every minute of the last 7 days, each release leaves a copy, and the trash and the history are in the app. A
  copy every night would be in the same account, without the images. Against losing the account, only a downloaded backup helps, and the app reminds of it.

**Considered.**

- _An agent publishes after each merge:_ needs no token at GitHub, but depends on the agent and on this computer.
- _An approval at GitHub for each release:_ the user cannot judge more there than the checks can, and would only wait.
- _Going back by itself when the published app does not work:_ nobody but the user knows whether something was written since. The message says how.

**Consequences.** Merging is the moment of publishing, so whatever is not ready stays on its branch. The token at GitHub can publish and read the data: only what runs
on `main` gets it. It ends after a year.
