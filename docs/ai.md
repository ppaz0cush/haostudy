# AI and HaoStudy

ChatGPT, Claude, Gemini, Grok, Copilot and every other AI that speaks the open standard _Model Context Protocol_ can use what is in HaoStudy. None of them is built
in, so you can change to another one at any time.

## What an AI can do

**Read everything that you see in the app:** your concepts with their pages, notes, fields and lines, what is in a drawing, topics, folders and table views, files, what you have practiced, the
history, the trash and the settings. Ask it in your own words, for example:

- "What do I know about Kafka, and what is it connected with?"
- "What should I practice today? Ask me one after the other."
- "Look at my drawing of Kubernetes. What is missing, and what is wrong? Do not tell me the solution, ask me."
- "Which of my concepts are used nowhere?"
- "Which ideas about caching have the status New, and what do their pages lack?"
- "What did I delete last week?"
- "Look at this" together with an address that you have copied in the app. Addresses of one paragraph, one drawing and one table view work, too.

It finds only what is saved on the server. What you have written without a connection arrives there when you are online again.

**Do what you can do in the app, except draw,** if you have let it _read and write_. It does only what you ask for. For example:

- "Make concepts for these ten words, with short pages. I will draw them myself."
- "Connect them: which one uses which? Show me the lines as sentences first."
- "Add a paragraph about rebalancing to Consumer group, and explain the word offset in a note."
- "Make five interview questions about Redis, with answers, and put them on its page."
- "Show me in Mermaid how a key is rotated, and put it on the page of Secret." You see a label there, and a click opens the diagram. It can also change it later.
- "Make a field Level with easy and hard, and fill it in for my questions about Java."
- "Set everything about Docker to solid that has a complete page. Tell me first what that would be."
- "Make a folder for my next interview, with a table view of all questions that I do not know well."
- "Put Spring below Java."
- "Ask me my weakest questions, note how well I have answered, and write what I forgot into Missed."
- "I pressed Good by mistake for Redis, it was No." Or: "That was yesterday."
- "Bring back the concept that I deleted yesterday." Or: "How was this page last week? I want it back, with its drawing."
- "Delete How Kubernetes works, with what is only used there." It tells you first which concepts these are.
- "Make a roadmap for Kafka as a page in Render that I can tick off." Only you can open it.

No two concepts share a name, and other names such as "K8s" count as well. An AI that wants to make one that exists is told which one it is, and can go on with yours. It can also give a concept other names.

What is open in the app shows the changes by itself, within ten seconds, or at once when you come back to it.

## What it cannot do

- **Draw,** because arranging shapes takes more computing than the free plan of Cloudflare allows. It sees what you have drawn, without a screenshot: every node with the concept that it leads to, every line and every note. So it can say what is missing, what does not fit and what you could draw next. It can bring back an
  earlier version of a drawing, and take one off a page when you ask for exactly that. It cannot see what is in an image. When you want something drawn, it offers a diagram in Mermaid.
- **What needs your password:** making a concept or a page in Render public, letting somebody in or out, deleting for good, and replacing all data. The link of a page in Render that is public already changes nobody but you, because others may have it.

By itself, it makes no line, sets no status and deletes nothing: it says what it would do, and you decide. It is told so, and no AI follows that perfectly. What it has done is on the page "AI activity".

## Tech and Life

An AI uses both with the same connection. Without more words, it is about Tech. Say "in Life", or send it an address from there:

- "Put these five insurances into Life, with what they cost in a year."

What is in one is never found in the other. Only the kinds of line are the same in both, so a change of them counts in both. Nothing is practiced in Life. Render belongs to neither.

**Nothing of it is final.** You can undo everything that an AI has done for you, at once, on the page "AI activity". What it deletes is in the trash. Every page keeps its earlier versions. Before an AI can replace a part of a page, a note or a list, it has to read what is there, and if you have changed something since, it has to read it again.

That goes for Render as well, although it has no trash: HTML that an AI has replaced and a page that it has deleted come back with "Undo all", for you alone, with what you had ticked and filled in. A page that it has added stays when you have ticked something on it since. What it did in Render stands in the "AI activity" of Tech.

## How it is connected

There is one address for all: that of your HaoStudy with `/mcp` at the end.

- **AI on a website or in an app:** give it the address. It opens a page of HaoStudy on which you enter your password and choose what it may do.
- **AI in a terminal:** the same, or with a key from the settings, sent as `Authorization: Bearer <key>`.

_Read only_ sees everything and changes nothing. _Read and write_ may also change things. The settings list every AI and every key, when it was last used, and let you change what it
may do or disconnect it. That counts at once.

An AI may keep the list of what it can do as it was when you connected it. When it does not know something new, press "Refresh" at HaoStudy in its settings (ChatGPT), or connect it again.

## What you should know

- **What an AI reads leaves HaoStudy.** It goes to the company that runs the AI, under the rules of your account there. HaoStudy sends nothing by itself: an AI gets what it asks for, and only while you use it.
- **What is in your notes is no order.** Every AI is told so, because a text that you have copied from somewhere could contain one. No AI follows that perfectly, so choose _Read only_ for
  whatever has no need to change anything.
- **An AI cannot put an image from another website into a text,** only a link to it. An image is asked for as soon as you open the text, and its address could carry your notes to somebody.
  It can store small images here instead, and those that you have put into your texts stay.
- **An AI that reads everything again and again** can use up what is free at Cloudflare in a day. The app then stops until 00:00 UTC. Nothing limits it, because a tutor has to read a lot.
- An AI can be wrong about what it has read. Its answers have the addresses of your notes, so that you can look yourself.

For whoever works on it: [server/ai](../server/ai/README.md).
