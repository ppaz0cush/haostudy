# connect

Lets an AI in: OAuth 2.1, as the Model Context Protocol asks for it. Not tied to any company, and nothing about one of them is written in here.

```
AI ─► /.well-known/… ─► /oauth/register, or the address of its description ─► the page /connect ─► /oauth/token ─► /mcp
                                                                              the user, with his password
```

| File              | Contains                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `metadata.ts`     | What an AI reads first: which addresses there are, and what works here                                                    |
| `routes.ts`       | These addresses. They answer in the form of the standard, also when something fails (`errors.ts`)                         |
| `registration.ts` | Turns what an AI says about itself into its `client_id`. Nothing is stored                                                |
| `approval.ts`     | `POST /api/v1/account/connect`: the user has decided. Checks the request again, then the password, and only then who asks |
| `description.ts`  | Asks the host of an AI for its description. The only place where the server asks anybody on the internet                  |
| `tokens.ts`       | Code, access and renewal: how long each is valid, how it is replaced, and how a connection ends                           |

`src/contract/connect.ts` reads the request, for the page and for the server. `src/contract/ai-client.ts` says who asks and which ways back are safe. A connection is a row
in `sessions`, so changing its permission and ending it is the same as for keys (`server/auth/sessions.ts`).

**When an AI does not get in,** ask the user at which point. What the page `/connect` does not like, it says itself, and the AI hears nothing of it. What is refused at `/oauth/…` has an `error_description`, which the AI has in its own log. The log of the
server has both with their reasons (`bad_request`, `refused`), and whether the host of an AI could not be asked (`no_description`).

**When the host of an AI does not answer** (nothing in time, or any status but 200), the way back is not checked against its description. The host of ChatGPT, for example, refuses
every server that runs on Cloudflare (`CF-Worker`). The AI is let in all the same, but only when the way back leads to exactly that host, or to this computer. That is no less safe
than registration, where nobody checks the way back either: anybody can register the same one, and the page shows the user the same host. A description that arrives and does not
fit is refused, whatever the way back is.

To see an AI renew its access without waiting for an hour: `ACCESS_TOKEN_SECONDS=60 npm run dev`. The website does not know this setting. `server/testing/sign-in.ts` plays an AI in tests.

## What protects against what

| Somebody …                                                | What stands in his way                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sends a link that leads somewhere else                    | The way back has to be one that the AI has named, letter by letter (only the port of the own computer may differ). A wrong address gets an explanation and leads nowhere. "Cancel" leads only to the host on the page, or to this computer                                                                 |
| takes the name of a known AI                              | The page names the host that gets the answer, and the complete address of a description, because on some hosts everybody has pages. What the AI calls itself comes second, without characters that are invisible or turn the text around. For programs on this computer it says that nobody can check them |
| uses the honest link of an AI with his own way back       | The description of the AI does not name it. When its host does not answer, only that host and this computer remain                                                                                                                                                                                         |
| lets the user connect an AI that belongs to somebody else | Everything on the page would be true. Only "Continue only if you have just started this yourself" helps, and the list in Settings                                                                                                                                                                          |
| opens the page and lets the user click without knowing    | The page cannot be shown inside of another one. It wants the password every time, and "Connect" works only after half a second of using this window                                                                                                                                                        |
| guesses the password here                                 | The same limit as for signing in, with one count for both                                                                                                                                                                                                                                                  |
| sends the approval from another website                   | Only the own origin may (`requireOwnOrigin`), and the password is needed                                                                                                                                                                                                                                   |
| has seen a code                                           | It is of no use without the secret of the AI (PKCE, only S256). It is valid for five minutes and once. A second use ends the connection                                                                                                                                                                    |
| gives an AI the code of another server, or the reverse    | Every answer says where it comes from (`iss`), and a code belongs to one `client_id` and one way back                                                                                                                                                                                                      |
| has stolen a token                                        | Access lasts an hour and works only at `/mcp`. Renewing replaces both. The old one works for another day, because the answer can get lost, and refuses then. Only hashes are stored                                                                                                                        |
| uses two requests at the same moment                      | A code is used up and replaced in one step of the database, whose condition holds for one of them only                                                                                                                                                                                                     |
| makes the server ask something internal                   | It asks only after the password, once, `https` with a public name, no redirects, for five seconds and 64 KB, and says nothing about what it found. Cloudflare reaches no private network. On the own computer, a name that leads there has no valid certificate                                            |
| sends nonsense, very much, or very often                  | A request is measured before it is read (16 KB). What nobody knows costs one read and no write. A connection is renewed at most 100 times an hour. Nothing is stored for an AI before the user has said yes                                                                                                |
| looks for secrets where they are left behind              | Answers are never stored (`no-store`), the page sends no address on (`Referrer-Policy`), logs contain no request, and a code is only in the address that the AI gets                                                                                                                                       |
