# account

Who may use the data: one owner with a password, and no user name.

- `SignInForm` and `SetUpForm` are shown before the app starts (`app/Root.tsx`). Only a local server lets the first password be chosen in
  the browser.
- `AccessDialog` appears while the user is working and the session has ended, or the app was updated on the server. Nothing that was written is
  lost: it stays in the queue and in the journal.
- `AccountSettings` is the section "Account" of the settings: `ChangePassword`, and `BrowserList` with signing out.
- `AiSettings` is the section "AI access". `ConnectAi` says how to connect an AI, and creates keys (`NewKeyDialog`). A new key needs the
  password, because it has access for good. `AccessList` shows all AIs and keys, what each of them may do, and
  a link to what it has done (`ai-activity`).
- **The lists only show what the server says.** After every change they are loaded again, also when it has failed, and `AccessList` as well
  when the user comes back to the page. When the server cannot be asked, it shows nothing instead of something that may not be true any more.
- `CopyField` is for a text to copy. Where the browser does not let a button do that, it selects the text for Ctrl+C.
- `PasswordInput` works with password managers. They need the hidden user name. It is marked as private (`data-private`) for AIs that look
  at the screen.

What happens with a password is in `src/data/account.ts` and `src/contract/password.ts`. Tests: `tests/e2e/start.spec.ts`,
`tests/e2e/account.spec.ts`, `tests/e2e/ai-access.spec.ts`.
