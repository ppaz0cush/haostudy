# The model

The version for the user is the page "How it works" in the settings of Tech and Life. Its sentences are in `src/features/settings/how-it-works/chapters.tsx`. It says only what the app does already, so whoever
builds something of this page changes that one too.

What the user has decided on 2027-01-01, in his words. This is the requirement: where another document or the code says something else, this page is right. Nobody changes it
without him.

## Words

| Word           | What it is                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Workspace**  | Tech or Life. They share only the kinds of line, nothing else                                                        |
| **Folder**     | One item on the left side. It has table views, and can have other folders in it                                      |
| **Table view** | A list of concepts with its own filter, sorting and columns. A tab in a folder                                       |
| **Concept**    | One thing to learn or practice. It has a name, a page, topics and fields. It is the root, and the only main table    |
| **Topic**      | What a concept is about. Topics are a tree, and a concept can have several                                           |
| **Field**      | Everything else about a concept, shown as a column: type, status, priority, or his own                               |
| **Page**       | The inside of a concept: a list of blocks. For a question, it is the answer                                          |
| **Block**      | One piece of a page: text, picture, code, drawing or question                                                        |
| **Drawing**    | A knowledge graph, mindmap or Excalidraw. It lives on one page. No AI draws                                          |
| **Node**       | One item in a drawing. It is text, and can have a note and point to one concept                                      |
| **Note**       | A small text on anything on a page or in a drawing. It is seen on hover, and never opens a page                      |
| **Line**       | How two concepts relate. A solid arrow in the knowledge graph                                                        |
| **Practice**   | Going through a table view one concept at a time: answer without looking, open the page, rate yourself. Only in Tech |

These are the words in the app. `connection`, `board`, `view`, `subpage`, `tag`, `draft` and `wiki` (as a place) are not shown any more.

## Workspaces

- Tech is what Main and the Wiki were, Life is what Draft was. They load, find, count, link and connect nothing of each other. Each has its own folders, topics and fields. Only the **kinds of line** are one list for both (the user wanted it for Main and Draft on 2026-12-31, and for Tech and Life on 2027-01-01): adding, changing, ordering or deleting one counts in both.
- Life has no practice: no type "question", no button, and none of the fields Last result, Practiced and Missed.

## Concepts and fields

- Only the name is required. It can have several lines: lists and drawings show the first one, practice shows all.
- Two concepts of a workspace never have the same name (decided on 2027-01-01). Capitals and spaces at the ends make no difference, accents do. Who types a name that exists is told so, and can open the concept that has it. A node or words point to the one that exists. Tech and Life do not count for each other, and neither does the trash.
- A concept can have **other names**, as many as he likes: "Kubernetes" has "K8s" (decided on 2027-01-01). It stays one concept with one page. The search, "Point to a concept" and "@" find it by each of them, and a name that is another name of a concept is taken as well. What is written on a node or in a text stays as it is.

| Field       | Values                                                                                                                                                                                                                                                       | Filled in by |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Other names | further names for the same thing                                                                                                                                                                                                                             | user, AI     |
| Type        | idea, wiki, question, template, or his own. One. It can be changed at any time, and the page stays                                                                                                                                                           | user, AI     |
| Topics      | several, from the tree                                                                                                                                                                                                                                       | user, AI     |
| Status      | how good the page is. new: almost empty. editing: not enough yet. learning: enough to practice. solid: perfect                                                                                                                                               | user, AI     |
| Priority    | what he does with it. high: the big pages that hold most of the knowledge, which he opens to learn. medium: everything else, and every new concept. low: he may delete it later. Whether a big page is good or messy says the status (decided on 2027-01-02) | user, AI     |
| Last result | how well he knew it: No, Partly, Good                                                                                                                                                                                                                        | practice     |
| Practiced   | when he practiced it last                                                                                                                                                                                                                                    | practice     |
| Missed      | a quick note: what he did not remember                                                                                                                                                                                                                       | user         |
| Used in     | in how many drawings, links and lines it appears                                                                                                                                                                                                             | the app      |
| His own     | choices (one or several), text, number, date                                                                                                                                                                                                                 | user, AI     |

- **His own fields:** "+" after the last column, a name, what it holds. At once it can be a column, a filter, a sorting, and what practice goes by. It belongs to the workspace, its value to the
  concept. Only the table view where it was made shows it, the others can. The page of a concept shows every field that has a value.
- He can rename and delete his own fields and choices. A deleted field comes back with its values. The ready-made ones can be hidden, not deleted. The same is true for the types "question" and
  "template". No formulas, no fields that point to concepts.
- **Topics** have a name and a color, no page. Filtering by one finds everything below it as well. A concept gets only the nearest topic. A concept with two topics exists once, and no table shows it
  twice. Moving a topic moves what is below it. Deleting one deletes no concept: its concepts get the topic above it, and the topics below it move one step up. A concept that is made in a drawing gets the topics of its page.

## Folders and table views

- The left side has only folders, as deep as he likes. Nothing there is fixed: everything can be renamed, moved and deleted, also "Everything", which is a table view without a filter.
- A folder gives no filter to what is in it. Folders and table views hold no concepts: deleting them deletes none.
- Each table view has its own filter, sorting and columns. Showing one as cards, and having one as a block on a page, were planned here. He decided on the same day to leave out both.
- **Filter:** simple buttons for every day, and "Advanced" with and, or, not, and one group inside. Both know all fields, also his own and hidden ones.

  | Holds   | Can be asked                                              |
  | ------- | --------------------------------------------------------- |
  | Choices | is, is not, is empty, is not empty                        |
  | Text    | contains, does not contain, is empty, is not empty        |
  | Number  | equal, more than, less than, is empty, is not empty       |
  | Date    | before, after, in the last … days, is empty, is not empty |

- A new concept gets what the filter asks every concept for, such as its topic and type.
- Templates appear only in a table view that asks for the type "template".
- A click on a name opens the page on the right side, and the table stays visible. It can also fill the window.

## Pages

- Blocks are added with "/". A question block makes a new concept of the type question, and connects it with this page by the line "asks about".
- **Colors are one list everywhere** (decided on 2027-01-02): topics, fields, lines, nodes, and the words, backgrounds and table cells of a page offer the same ten, in the same order, and each looks the same wherever it is. Words that have another color already, such as brown and yellow, keep it. Excalidraw has colors of its own.
- **Mermaid** is a block for a diagram that is written as code, mostly by an AI (decided on 2027-01-01). On the page it is only a label. A left click opens the diagram in a new tab at mermaid.live, a right click has "Change code". The user pastes the code, or a link of mermaid.live. It is no drawing: nothing in it points to a concept, and an AI
  may write and change it.
- **Columns** (decided on 2027-01-02): "/column" puts two or three beside each other, with any blocks in them. Their width can be dragged, and blocks go in and out by dragging. Where there is no room, as in a narrow side panel, they stand below each other.
- A link is a normal link: it is no line, and shows nothing on hover.
- An old version brings back the text, the drawings and the notes of this page. Other pages and the lines stay as they are.

## Drawings

- Three kinds: knowledge graph, mindmap, Excalidraw. Each lives on one page. Its nodes only point to concepts, so a concept can be in many drawings.
- **"+ New", Knowledge graph, a name, Enter** makes the concept, puts an empty graph on its page, and opens it on the full screen. Closing that leads to the page. "/" on a page does the same there.
- **A node is the same in all three.** It is text until he chooses "Point to a concept": a list that begins with the words of the node, where he takes the concept that has this name, another one, or a new one. There is no second button for a new one (decided on 2027-01-01). The note of the node becomes the first text of a new page; with a concept that existed, it stays a note. ↗ means that it is a concept, ● that it has a note. They are
  signs, no colors or borders, because those are his in Excalidraw.
- A click selects a node, a click on ↗ opens its page on the right, and the drawing stays visible. Changing the text of a node changes only this node, not the name of the concept.
- **Arrows in the knowledge graph:** solid is a line between two concepts, dashed is only drawn, because one end is only text. When both ends are concepts, it becomes a line. Lines between concepts
  on a graph appear by themselves. Deleting a line deletes it in every graph, "Hide here" hides it in one.
- Branches of a mindmap mean "inside", and arrows in Excalidraw are only drawn. They are never lines.
- **Colors in a mindmap** (decided on 2027-01-02): every single node can have its own, also the one in the middle. A new node takes the color of the node before it: with Tab and Enter the one he is on, with a double-click anywhere the one that he made or selected last. The first one is blue. Coloring a node changes only this one; "Color everything below too" is a
  second entry. A node keeps its color when it is moved.
- Frames around nodes stay in the knowledge graph.
- An overview with details: a part becomes a concept, and its details are drawn on its page. So a graph can be inside of a graph.
- A concept says where it appears.

## Lines

A kind from a list, such as "uses", or his own words, as today. A line can have a note, which every graph shows.

## Notes

- **On words** (also a part of a word): a dotted underline. **On a whole block:** ● at the side, and only hovering over that opens it. **On a node, a drawn arrow or a line:** ●.
- It has several lines, bullet points, numbers, bold, italic, code and links. No pictures, tables, drawings, "/" or another note. It is stored as Markdown in a text field.
- While writing he sees real bullets. It stays open while the mouse is in it. A click into it edits it.
- A word has one note. Who selects words of which one has a note gets that one, and nothing is overwritten.
- It belongs to exactly one place, and is stored in it. Copying, moving, undo and old versions take it along. Deleting the note leaves the words.
- "Point to a concept" is there for words as well: they become a link.
- A concept has no note, because it has a page. Hover shows notes and nothing else: neither links nor concepts show anything.
- The search finds notes and leads to their place. No list shows them.

## Practice

- A button on every table view in Tech. It shows the same concepts one at a time. It works for every type, so also for system design.
- The name (all lines), then "Show answer", then the page. Below it "Missed" and the priority, which can be changed, and No, Partly, Good. Before the answer, nothing else is shown, because it would help.
- **Random:** mixes everything, and leaves out what was just practiced: No comes again tomorrow, Partly in 3 days, Good in a week. **Weak first:** the weakest topics, and in them the weakest
  concepts. Nothing is left out. The button says how many there are. A table view remembers its order.
- After 3 months, a result counts as "not practiced".
- He can stop at any time, and everything is saved at once. "Back" corrects the last rating. At the end, what was not Good can be repeated.
- Space shows the answer, 1, 2 and 3 rate.
- Every result stays in the history of the concept, with its date.
- No plan, no "today", no reminders, no goals, no clock, no written answer.

## Deleting and cleaning up

- Everything that is deleted goes to the trash, and comes back with one click, with its page, drawings and lines.
- Deleting a concept whose page has drawings asks what goes along. What is only used there is chosen, what is used elsewhere is not, with the reason. It looks deeper: a concept on it that has a graph
  of its own. It says "has text" where something would be lost. One step, one undo.
- There is no archive.
- A table view with "used in 0 places" finds what is not used. Texts in drawings are in no list and need no cleaning.

## Sharing

Decided on 2027-01-02. Everything is private until he makes it public, and only he does that, no AI.

- **A concept** has "Share" in its three dots. Then everybody with the link can read its page, without a password: `https://render.<name>.workers.dev/<id of the concept>`. It is the real page, read-only, as it is saved at that moment, no copy. A shared concept says so at the top of its page, with "Copy link" and "Stop sharing". Sharing it again gives the same link.
- **Visible** are its name, text, tables, images, drawings, Mermaid, and his notes. **Never visible** are status, priority, fields, topics, results, "Missed", other names, the list of lines, earlier versions, and any other page. A link to another concept is plain text, unless that one is shared as well. A graph shows the names that are on it.
- One link opens one concept, never a folder. Deleting the concept ends it, and a concept from the trash is private.
- **A page of Render** is public or private. New ones are private, those from before stay public. For a stranger, a private page looks as if it did not exist. Its readable link stays the same. A click on it in HaoStudy, in Render or on the page of a concept, opens it for him.
- **A private page of Render remembers what he ticks and fills in,** on every computer, apart from the HTML: a new version of the HTML keeps it, and deleting the page deletes it. A public page does not. "Download all HTML pages" has only that.

**Render lists what is public** (decided on 2027-01-02): beside the pages of HTML also every concept that he shares, from Tech and Life, with All, Public and Private above. "Stop sharing" takes a concept out of that list and leaves it in its workspace. Concepts that are private are not there. Render has no archive any more: a page is there, or deleted.

What is public stands in one list for all kinds, so something else can become public later.

## AI

- **It can do everything that he can do, except draw** (decided on 2027-01-02), when he asks for it: also set the status, make and change lines and their kinds, write "Missed", correct what was practiced, and add and change HTML pages of Render, which are private then.
- **It does not draw,** because arranging shapes takes more computing than the free plan of Cloudflare has. It offers Mermaid instead. Only an AI that tries out the app in a copy for development can draw there.
- **Only he,** with his password: letting somebody in, making something public, deleting for good, and replacing all data.
- Everything that it did can be undone.

## Adding things later

There is one root, and everything new plugs in: a fact is a field, a kind of thing is a type (both without code), and a block, a kind of drawing, a way to show a table view, or an action on one is a
folder of its own that can be removed without touching the others. This is the reason for the whole redesign.

## What happens to what is there

He decided at first to copy by hand, and on 2027-01-02 that a program moves his notes once, when the new app goes online. Old backups are not read any more. What was where now has its place here:

| Before                              | After                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Main and Wiki; Draft                | Tech, where a wiki has the type "wiki"; Life                                                                |
| Concept                             | Concept, type "idea"                                                                                        |
| Question                            | Concept, type "question". The answer is the page, the note is "Missed", its concepts are lines "asks about" |
| Board                               | A new concept with the drawing on its page                                                                  |
| Template                            | Concept, type "template"                                                                                    |
| Connection                          | Line                                                                                                        |
| Pages in the sidebar, saved views   | Folders, table views                                                                                        |
| What was put on a page by hand      | A field of his own, "Page", so that nothing is lost                                                         |
| Diagram with layers                 | One drawing for each layer, below each other                                                                |
| Note of a box                       | A note. A concept when it has more than a note can have                                                     |
| Description                         | The first text of the page                                                                                  |
| Ratings 1 to 5                      | 1 and 2 are No, 3 is Partly, 4 and 5 are Good                                                               |
| Archived                            | Like everything else                                                                                        |
| Answers that were written           | They stay with the result that they belong to                                                               |
| Revision, topic pages, Fundamentals | Gone: a table view and its button do this                                                                   |
| Render, exploring from a concept    | As before                                                                                                   |

Old addresses lead to the beginning of Tech or Life.
