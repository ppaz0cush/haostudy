# connect

The page `/connect`, on which the user lets an AI in. An AI opens it, often in a small window of its own. `main.tsx` shows it instead of the app: it loads no data, and nobody has to be signed
in.

- `ConnectPage` says what stands in the way: the page was opened by hand, the AI asks for something that is not possible, or there is no password yet. Who asks and whether that is
  possible is decided by `src/contract/connect.ts`, for this page and for the server.
- `ConnectForm` shows who asks, and lets the user choose what the AI may do. Only its address is certain. What it calls itself comes second.
- `useAttention` keeps "Connect" from being hit by a click that was meant for another window.
- Nothing here leads anywhere until the user has decided. After that, the browser goes back to the AI, and this page leaves its history.

What protects this against others: [server/connect](../../../server/connect/README.md). Tests: `tests/e2e/connect.spec.ts`.
