# mermaid

Diagrams that are written as code, mostly by an AI. On the page they are only a label that opens the diagram at mermaid.live: no library, no frame and no picture, because the user wanted the simplest form
([the model](../../../docs/model.md#pages)).

- `mermaid-block.tsx` is the block that `src/app/plugged-in.ts` adds: the label and its menu. It is a real link whose address is ready before the click, because a browser blocks a tab that is opened after waiting.
- `DiagramForm.tsx` is the popup for the code and the name. Leaving it by a click keeps what is written, and Escape gives up.
- `src/domain/mermaid` knows the rest: `kinds.ts` the kinds of diagrams and what certainly is one, `pasted.ts` the code between fences and tags, `address.ts` the address and the links of mermaid.live, `repair.ts` what makes
  the code of AIs work. Pasting straight onto a page is in [documents](../documents/README.md) (`pasted-mermaid.ts`).

**What is stored is what he pasted.** `repair.ts` only changes what goes into the address, and nothing that works. No test can draw a diagram, so `repair.test.ts` has the result for each sample: before you change one, open it at
mermaid.live, with invented content only.

**Light or dark** is what the computer is set to: mermaid.live ignored the theme in the address when it was tried in January 2027. Whoever wants something else for it can switch once at https://mermaid.live/edit, and the browser remembers that.

Tests: beside the domain, and `tests/e2e/mermaid.spec.ts`.
