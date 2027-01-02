# render

The tab Render: everything that has an address for others. That is pages of HTML ([why](../../../docs/decisions/0020-render.md)). Only he can open them, until he makes one public ([how](../../../docs/decisions/0028-private-pages.md)). And it is the concepts that he has shared, as long as they are ([why](../../../docs/decisions/0031-render-lists-what-is-public.md)). It is beside the workspaces and uses nothing of them: the server tells it the names. `src/app/render` shows it on a page of its own, `render.html`.

| File                                  | Responsibility                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `PageList.tsx`, `page-columns.tsx`    | Everything on the screen: the list, search, selection, and what is dropped or pasted           |
| `items.ts`                            | What a page and a shared concept have in common, as a row                                      |
| `page-actions.ts`                     | What can be done with them, with its wording, and the menu that offers it                      |
| `read-pages.ts`                       | Files, archives and copied text become drafts with a title and a link, or a reason why not     |
| `add-pages.ts`                        | Sends drafts. Asks when a link is taken, and keeps what has not arrived so that it can be sent |
| `SameLinkDialog.tsx`, `Uploads.tsx`   | That question, and the lines about what is not saved yet                                       |
| `AddPageDialog.tsx`, `LinkDialog.tsx` | Choosing or pasting HTML, and another link                                                     |
| `use-dropped-files.ts`                | Files above the window                                                                         |

What a private page remembers of what he ticks is none of this folder: [src/page-script](../../page-script/README.md).

What is stored, and how a change is shown before the server has it: `src/data/render.ts`. The server: `server/render`.

## Rules

- **Nothing becomes public by accident.** Only `makePublic` does that, and everything that is added is private. Ctrl+V only takes what begins like a whole page, and says so otherwise: he copies parts of his notes all the time.
- **HTML is never shown inside of the app,** neither in a frame nor as a preview. It could do there whatever the user can. A click opens its own address, for a private page through `toRenderPage`.
- **What is final asks first:** deleting, and new HTML in the place of a page. Everything else happens at once.
- **An address comes from `addressOf`,** never from the address of the app: that one may have a domain that ends. What a click opens comes from `hrefOfItem`.
- **Of a concept, Render only ends that it is shared.** Everything else is done in its workspace, also sharing it again and deleting it.

Tests: `read-pages.test.tsx`, `src/data/render.test.ts`, `tests/e2e/render.spec.ts`.
