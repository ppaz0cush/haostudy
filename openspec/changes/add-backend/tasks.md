# Tasks

Every task ends with a runnable app and passing checks. Work happens on the branch `feat/backend`. A box is only ticked when
somebody has seen it work.

## Foundation

- [x] BE-00 Investigate the repository and the audit. Baseline on 2026-12-25: 417 unit tests, 149 scenarios, 6 of 6
      performance targets
- [x] BE-01 Design, tried out against the real runtime
- [x] BE-02 Worker, local development, test projects
- [x] BE-03 Database schema, migrations, saving and loading records
- [x] BE-04 Password, sessions, keys, rate limit (screens for keys and sessions: BE-09)
- [x] BE-10 Server gateway: the app runs on the server, with several tabs and computers

## Features

- [x] BE-05 Knowledge, topics and connections in the API
- [x] BE-06 Documents, drawings and files in the API: limits, private access
- [x] BE-07 Boards and graph in the API
- [x] BE-08 Questions and reviews in the API
- [x] BE-09 Preferences on the server, screens for keys and sessions, trash and earlier versions
- [x] BE-11 Import from the browser, and tests with data of every earlier version

## Operation

- [x] BE-12 Backup, restore, and proof that a backup can be restored. The folder for automatic copies is up to the user
- [x] BE-13 Inspection and integrity tools, OpenAPI and the guide for agents
- [x] BE-14 Browser scenarios on the server
- [x] BE-15 Performance with the expected and the stress dataset (`docs/testing.md`)
- [x] BE-16 CI and deployment. The checks run at GitHub after every push. Publishing was never tried at the real Cloudflare
- [x] BE-17 Independent audits of data safety, use, operation and handover, and two security reviews. Everything significant is fixed, except for
      six findings of the second security review that are open by the user's decision (`SECURITY-REVIEW.md`)
- [ ] BE-18 Local environment for acceptance

## Waiting for the user

- For the real publication: a Cloudflare account and the settings at GitHub, step by step in `docs/deployment.md`. The code itself was
  pushed on 2026-12-25, when the user asked for it.
