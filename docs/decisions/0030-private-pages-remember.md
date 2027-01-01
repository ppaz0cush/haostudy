# 0030 A private page of Render remembers what he ticks, with a script that comes in front of it

**Context.** ChatGPT makes roadmaps for him, each as one HTML file with check boxes and fields. He ticks what he has learned, and on another computer, or when the browser throws away what it has kept, everything is gone. He has many small ones, and deletes them when they are done (2027-01-02, [the model](../model.md#sharing)). Since
private pages have [an origin of their own](0028-private-pages.md), they cannot even keep something in the browser any more.

**Decision.**

- _The server puts a script in front of a private page when it sends it_ (`src/page-script`). It is the first thing that runs. The stored HTML never changes, what he downloads has nothing of it, and a page that is public comes without it: visitors would all tick the same boxes.
- _One row for each page,_ `render_memory`: names with texts, and a version. It goes when he deletes the page, and stays when the HTML is replaced, renamed, archived or made public for a while, and when an AI deletes the page, because he can take that back. 200,000 letters at most.
- _The page gets a `localStorage` that is the same on every computer._ It is filled before the page begins, and saved a moment after each change. Most pages that ChatGPT makes keep everything there themselves, so nothing else has to be known about them.
- _For all others, the script remembers the fields:_ check boxes, radio buttons, choices, text fields and elements in which he can write, never passwords, files and searches. It fills them in with a click and the events that a person causes, so that progress bars and React notice it. Whether the page keeps a field itself is found out from what is different in its `localStorage` after he has used it: a step by its id, its words or its place is enough, and for a habit the day beside its name. A count of points, or the days on which he has learned something at all, is not.
- _A tick in the wrong place is worse than one that is missing._ When the page writes a step down itself, it alone decides what is ticked, such as a habit tracker that is empty each morning. In the same HTML, a field is only found by its exact name: its words, the heading above it, and its id. In a new version, the words count, when they are there
  only once, and never the number: "step-3" is often another step then. The number in front of "2. Kafka" or "Day 2: Kafka" is not one of the words. That even corrects a page that has counted its steps anew and ticks others by itself.
- _Two computers do not take away from each other what was ticked._ Each change says which version it knows. When somebody was faster, both are brought together, also inside of a JSON text, because most pages keep everything in one; of notes that were written in both places, all sentences stay (`src/domain/remembered.ts`). When he comes back to a page
  that has changed elsewhere, it starts again with what is there now. For a tab that is being closed, the server brings both together.
- _The script saves with a token that follows from the pass,_ and nobody gets from it to the pass, which opens the page. What it can do is to read and write what this one page remembers.
- _It says something only when something is not saved,_ in one sentence in the corner.

**Tried** in Chromium, Firefox and WebKit with eleven pages, and with more in three critical looks that have found forty mistakes in the first attempts: check boxes without any script, drawn from a list, with `localStorage`, with a progress bar and "Reset", with React, Babel, Alpine, its `$persist`, Vue, and pages that draw themselves late. Five of them are in `tests/e2e/roadmaps`, and each is ticked, loaded again, opened on another computer and
replaced by a longer version.

**Considered.**

- _Keeping it in the browser:_ that is what fails today.
- _Changing the HTML when he adds it:_ it would be another file than the one he has, and every new version of our script would have to change all of them.
- _Asking ChatGPT for pages that save to HaoStudy themselves:_ every page would need a key, and he would have to explain it each time.
- _Saving the whole state of the page:_ nobody can put a page together again from that, and a new version of it even less.

**Consequences.**

- A page that keeps only its points, and not for what, shows by counting them again that it does. They are put right, it begins anew once, and from then on it is filled in without hearing of it: its progress bar can be too low until he ticks something, and unticking a step there can take two clicks.
- When he writes a note of up to three words on two computers at the same time, and the page keeps it itself, the last one stays: it could also be the name of a column, and that must not become two lines.
- A field for a day into which the page writes today itself shows today. What he had chosen there counts until the page writes another day.
- Of a page that keeps more than 500 steps itself, only the first 500 are noted for a later version.
- Steps that he adds to a page with a button, and cards that are ticked by a click on them without any field, are only there again when the page keeps them in `localStorage`.
- Steps with the same words, in the same place below the same heading and without an id, cannot be told apart. After a new version, they are empty.
- A page that saves every second without him does so once a minute, and with what he does himself.
- A page that shows one week at a time and keeps nothing counts the ticks of the others only when he has opened them.
- `sessionStorage` works until the page is loaded again. IndexedDB and cookies do not work in a private page.
- Each time that he opens a private page costs two requests, and each pause after a change one. A page that is open and left alone asks for nothing.
- Without a connection, what he ticks is kept in the open tab and tried again. When he closes the tab then, the browser asks.
