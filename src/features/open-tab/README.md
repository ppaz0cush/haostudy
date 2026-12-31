# open-tab

Lets an AI see what the user sees (`get_screen`), and show something to the user (`navigate`). Only on the user's own computer: the website is built without it
(`use-open-tab.ts`), because there is nothing that it could connect with. The other side, and why they talk in this way, is in
[server](../../../server/README.md#open-tabs).

| File                  | Contains                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `connection.ts`       | Connects with the server, again and again, and says when the user has looked at the tab        |
| `open-page.ts`        | Finds the page for an id or an address of this workspace, and opens it unless the user is busy |
| `screen.ts`           | Address, theme, size, selection, open drawing and text of what is visible                      |
| `describe-element.ts` | The text: what a screen reader would say                                                       |

- **The user never notices it.** It starts with the app, not before, and an error in it is not reported: it tries again after 2 to 30 seconds, and at once when
  the user looks at the tab.
- **Nobody is interrupted.** While the user is writing or has a drawing open, nothing is opened, and the AI is told so. A cursor in a window that is behind
  another one does not count: the user is talking to the AI there.
- **A tab says why it cannot help:** signed out, or older than the server. It also catches up with the server before it answers, because a page in the background does
  not look for changes.
- **What an AI may not see** gets `data-private`, such as a password or a new key.
- Something new on the screen needs nothing here, as long as it has a role and a name.
