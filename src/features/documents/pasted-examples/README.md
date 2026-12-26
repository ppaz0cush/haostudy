# What other programs put on the clipboard

The structure is that of the original. The words are our own, and the design (styles, drawings of icons) is left out.

| Example                                         | Where it comes from                                                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `github.*`                                      | Copied in a browser from a discussion with alerts, December 2026; folded part, tasks and table added as GitHub renders them |
| `hello-interview.*`, `hello-interview-closed.*` | Copied in a browser from a problem breakdown, with the solutions open and closed, December 2026                             |
| `notion.md`, `notion.html`, `notion.json`       | Rebuilt from recordings in the tests of other editors, not copied from Notion by us                                         |
| `google-docs.html`                              | Rebuilt from recordings in the tests of other editors                                                                       |
| `ai-chat.*`                                     | Written from knowledge of ChatGPT and Claude, not recorded                                                                  |

When a website looks wrong after pasting: copy the smallest part that shows it, look at `text/html` in a `paste` listener,
keep the elements and classes, replace the words, and add it here with a test in `pasted-content.test.tsx`.
