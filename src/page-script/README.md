# page-script

The script that comes in front of every private page of Render, so that the page remembers on all computers what he ticks and writes ([why like this](../../docs/decisions/0030-private-pages-remember.md)). It runs inside of pages that somebody else has made, usually an AI, and that know nothing of it.

| File          | Responsibility                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`    | The beginning: takes what the server has written into the page, and puts everything together. Loads the page again when it is outdated |
| `memory.ts`   | What the page has now, and what the server has. The difference is what has to be saved                                                 |
| `storage.ts`  | `localStorage` and `sessionStorage` for a page that has none                                                                           |
| `controls.ts` | Check boxes, radio buttons, choices and text fields: how they are called, what they say, and how one is filled in                      |
| `fields.ts`   | Which field is which, who decides what it says, and when it is remembered                                                              |
| `evidence.ts` | Whether the page has written down a field itself: what is different in its `localStorage` after he has used it                         |
| `saving.ts`   | Sends changes, tries again, and asks for news when he comes back                                                                       |
| `loops.ts`    | Notices that filling in loads the page again and again                                                                                 |
| `notice.ts`   | One sentence in the corner when something is not saved                                                                                 |

How the changes of two computers are brought together is `src/domain/remembered.ts`, because the server does it as well.

`tools/page-script.ts` makes one line of JavaScript from it, which the server imports as `virtual:page-script`. What the server does with it, and the address at which it saves: `server/render/memory.ts`.

## What is stored

Names with texts, and nobody but this script knows what they mean:

- `l:<name>` is what the page has in its `localStorage`.
- `f:<kind, id, words, heading, card, number>` is a field, with its value, the version of the HTML in which he has filled it in, and the name in `localStorage` under which the page keeps it itself, if it does. The card are the words around it when several fields have the same ones, such as "Solved".

Rows from before stay readable: what this script writes, a later one has to understand.

## Rules

- **Never a tick in the wrong place.** When it is not certain which field it is, nothing is filled in. What the page keeps itself is its own.
- **It uses nothing of the app and nothing of the page.** Everything in a page can be different than expected, also `Map` and `fetch`: `tools/page-script.ts` lists what it takes from the browser before the page begins.
- **A mistake here must not stop a page.** What is added runs after the page has begun, or cannot fail.
- **Only what he does himself changes what is remembered,** never a script of the page (`isTrusted`), except in `localStorage`.
- **It stays small:** every private page has it in it, about 7 KB.

Tests: next to the files, and `tests/e2e/remembering.spec.ts` with the roadmaps in `tests/e2e/roadmaps`. A page with which it does not work belongs there, before it is repaired.
