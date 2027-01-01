# page-script

The script that comes in front of every private page of Render, so that the page remembers on all computers what he ticks and writes ([why like this](../../docs/decisions/0029-private-pages-remember.md)). It runs inside of pages that somebody else has made, usually an AI, and that know nothing of it.

| File          | Responsibility                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`    | The beginning: takes what the server has written into the page, and puts everything together. Loads the page again when it is outdated |
| `memory.ts`   | What the page has now, and what the server has. The difference is what has to be saved                                                 |
| `merge.ts`    | Brings together what two computers have changed, also inside of a JSON text                                                            |
| `storage.ts`  | `localStorage` and `sessionStorage` for a page that has none                                                                           |
| `controls.ts` | Check boxes, radio buttons, choices and text fields: how they are called, what they say, and how one is filled in                      |
| `fields.ts`   | For pages that keep nothing themselves: when a field is filled in, and when what it says is remembered                                 |
| `saving.ts`   | Sends changes, tries again, and asks for news when he comes back                                                                       |
| `notice.ts`   | One sentence in the corner when something is not saved                                                                                 |

`tools/page-script.ts` makes one line of JavaScript from it, which the server imports as `virtual:page-script`. What the server does with it, and the address at which it saves: `server/render/memory.ts`.

## What is stored

Names with texts, and nobody but this script knows what they mean:

- `l:<name>` is what the page has in its `localStorage`.
- `f:<kind, id, words, heading, number>` is a field, with its value, the version of the HTML in which he has filled it in, and the name in `localStorage` under which the page seems to keep it itself.
- `s:<name>` is a checksum of what stood there when he has last filled in something. When it is still the same and the page shows nothing of it, the page keeps something else there, such as a count.

Rows from before stay readable: what this script writes, a later one has to understand.

## Rules

- **It uses nothing of the app and nothing of the page.** Everything in a page can be different than expected, and may change while this runs.
- **A mistake here must not stop a page.** What is added runs after the page has begun, or cannot fail.
- **Only what he does himself changes what is remembered,** never a script of the page (`isTrusted`), except in `localStorage`.
- **It stays small:** every private page has it in it, about 5 KB.

Tests: next to the files, and `tests/e2e/remembering.spec.ts` with the roadmaps in `tests/e2e/roadmaps`. A page with which it does not work belongs there, before it is repaired.
