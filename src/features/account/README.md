# account

Who may use the data: one owner with a password, and no user name.

- `SignInForm` and `SetUpForm` are shown before the app starts (`app/Root.tsx`). Only a local server lets the first password be chosen in
  the browser.
- `AccessDialog` appears while the user is working and the session has ended, or the app was updated on the server. Nothing that was written is
  lost: it stays in the queue and in the journal.
- `AccountSettings` is the section "Account" of the settings: `ChangePassword`, and `BrowserList` with signing out. `AiSettings` is the section
  "AI access": `KeyList` with `NewKeyDialog`. All of them load the list again after a change, because the server decides who has access. A new
  key needs the password, because it has access for good.
- `PasswordInput` works with password managers. They need the hidden user name. It is marked as private (`data-private`) for AIs that look
  at the screen.

What happens with a password is in `src/data/account.ts` and `src/contract/password.ts`. Tests: `tests/e2e/start.spec.ts`,
`tests/e2e/account.spec.ts`.
