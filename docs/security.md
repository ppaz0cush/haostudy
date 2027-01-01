# Security

What protects the app: [publishing](deployment.md#what-protects-the-app), and for AIs [server/connect](../server/connect/README.md#what-protects-against-what). This page says what is known to be open, and what the reviews have
taught.

**What is proportionate:** this is the knowledge of one person, without other users, payments or secrets of a company. What counts, in this order: nothing that he has written is lost or changed, nobody else can read it, and it
never costs money. A repair that costs him a step every day has to prevent something that can really happen.

## Open

| #   | What can happen                                                                                                                                                                                                                               | What to do                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 16  | A strange website opens the page that lets an AI in, and has him hold Enter or click quickly. If the browser fills in his password, that presses "Connect", and the website can read everything until it is disconnected. Nobody has tried it | **He decided on 2026-12-28 to leave this.** Repair it only when he asks. A key that repeats should not count, and Enter and every click should start the half second again (`src/features/connect/use-attention.ts`) |
| 10  | A backup that somebody else has prepared can bring triggers and a sign-in of its own. It cannot reach other databases any more                                                                                                                | Check or restore only backups that you have made yourself. To close it, compare tables, indexes and triggers with what the migrations make (`tools/backup/restore.ts`)                                               |

**Accepted:**

- What he has undone, an AI can bring back, and it can change what he has practiced. It is told to do that only when he asks, he sees it in "AI activity", and takes it back there (38).
- One AI or key can use up what is free in a day, and then the app stops until 00:00 UTC. The same goes for a stranger who sends 100,000 requests, also to a link of Render: limits for that need a domain of one's own.
- A key that may write can change every setting, also the date of the last backup, so that the reminder stays silent.
- A refresh token that was stolen and used within a day lives on beside the real one, without a warning. Disconnecting the AI ends both.
- A page of Render is a neighbor of HaoStudy for the browser, so it can set cookies for both: enough of them push the session out, and he has to sign in again, or are so large that Cloudflare refuses every request of this browser until they are deleted
  ([how](deployment.md#investigating-problems)). Public pages also share what they keep in the browser (`localStorage`), so one can read what another one has noted. A private page has an origin of its own, which none of them can look into ([decision 0028](decisions/0028-private-pages.md)).
- **A private page can send everywhere what stands in it,** also what he ticks and writes there: it is a program of somebody else. It gets nothing else of his. A page at that address can find out whether he has opened a private page at a link that it guesses, when that page has frames in it.
- **Whoever uses his browser** while he is signed in can open his private pages there, also those for which this browser has a pass: up to 30 days after the last use, or until he signs out.
- Links of Render can be guessed, and they contain the name from which the address of HaoStudy follows. A key can read the list and the HTML of all pages where it gets complete backups (`/backup`).
- **What is public** ([decision 0027](decisions/0027-sharing.md)): whoever has a link can pass it on and keep what he has seen. A picture is sent as it was added, so a photo can say where it was taken, and of one that is cropped in a drawing, the rest can be seen as well; the app says that when he shares such a page. Names on a graph are shown, also of concepts that are private. A page that has pictures of
  other websites lets these see the visitor, as every website does.
- A browser that was signed out from another one keeps the images that it has loaded.
- **Diagrams in Mermaid open at mermaid.live** (agreed with him on 2027-01-01), a website of others. The code stands behind the "#" of the address, which a browser does not send to any server, and the page draws it there by itself. Tried on 2027-01-02: it reported the kind, the
  size and the time of a diagram for its statistics, and nothing of the code. The program of the page could read the code, and the address is in the history of his browser. Nothing of this happens before he clicks, and the app itself asks that website for nothing. Code that an AI has written can contain
  an image or a link to another website, which is then asked for: the same as with a link in a text that he clicks.

## What the reviews have taught

Independent agents looked at the server, the app and the tools on 2026-12-25, and at everything about AIs on 2026-12-27 and 28: 43 findings, of which 37 are repaired. All of it is in Git: `git show f142206:SECURITY-REVIEW.md`. The same
kinds of mistakes came back:

- **Taking something back is where words got lost** (23, 25, 26, 34), and the first repair helped only half. Reading the code did not show it, thousands of random histories did.
- **Whatever another website is asked for can carry notes out,** such as the address of an image that an AI has written (24).
- **A limit that is checked first and used afterwards** does not hold for many requests at the same moment (3, 4, 5, 13). Count in one statement.
- **A new table or route is open to every key** as long as nobody thinks of it (1, 11, 12, 21). Tests ask for a decision now: keep them.
- **"May only read" can still be expensive:** reading everything once used up the day (18, 19).

- **An address beside the app is no stranger for the browser** (tried on 2026-12-30, before Render had one). `workers.dev` addresses with the same name are one "site", so `SameSite` sends the session along. Nothing could be read or changed,
  but the server answered until it looked at where a request comes from. HTML that he adds must never be sent as a page from the address of the app.

**Look again** when something changes about who gets in, what strangers can see (`server/public`), what keys and AIs may do, or what is loaded from elsewhere. Best is an agent that has not written it, that tries things instead of only reading, and that knows this page. Numbers go on
with 44.

**Nobody has looked at:** the settings at GitHub and Cloudflare, attacks against the running website, and the library that speaks the protocol of the AIs.
