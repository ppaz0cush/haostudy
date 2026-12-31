# AI and HaoStudy

ChatGPT, Claude, Gemini, Grok, Copilot and every other AI that speaks the open standard _Model Context Protocol_ can use what is in HaoStudy. None of them is built
in, so you can change to another one at any time.

## What an AI can do

**Read everything that you see in the app:** concepts, questions, boards, drawings and mindmaps, connections, topics, subpages, templates, saved views, files, your practice and what you wrote from memory, the
history, the trash and the settings. Ask it in your own words, for example:

- "What do I know about Kafka, and what is it connected with?"
- "Which questions should I practice today? Ask me one after the other."
- "Look at my board about Kafka. What is missing, and what is wrong? Do not tell me the solution, ask me."
- "Which of my concepts are connected with nothing, and with what could I connect them?"
- "What did I delete last week?"
- "Which concepts have I changed in the last seven days?"
- "Look at this" together with an address that you have copied in the app. Addresses of one paragraph work, too.

It finds only what is saved on the server. What you have written without a connection arrives there when you are online again.

**Change what you ask it to change,** if you have let it _read and write_. For example:

- "Make concepts for these ten words, with short texts. I will put them on a board myself."
- "Add a paragraph about rebalancing to my concept Consumer group."
- "Make five interview questions about Redis with answers."
- "Ask me my weakest questions, and note how well I have answered."
- "Save a view with all Kafka questions that I have not practiced for a month."
- "Bring back the concept that I deleted yesterday." Or: "How was this text last week? I want it back."
- "Delete my board about Kafka, with the concepts that are nowhere else." It tells you first which ones these are.
- "Save a template for the search that only finds concepts and boards about Kafka, and let the search begin with it."
- "Make HaoStudy light."

It can create, change and delete concepts, questions, kinds of connections, topics, subpages, templates, saved views and templates of the search, write texts, add files up to about 700 kB, record practice, choose settings, and
bring back what is in the trash or in the history. What is open in the app shows the changes by itself, within ten seconds, or at once when you come back to it.

**It does not draw. You do,** because you learn by it. No AI makes a board, puts concepts on it, draws, or connects concepts. It sees all of that: every concept on a board with its place and its connections, and every shape of a drawing with its words, what the arrows connect
and what it leads to, without a screenshot. So it can be your tutor and say what is missing, what does not fit and what you could draw next. It can also rename a board, change its description, priority, topics and pages, and delete it, alone or with the concepts that are only on it (up to 50 things at once, more only in the app). It cannot see what is in an image.

**It works in Draft and in the Wiki, too,** with the same connection. Say so, or send it an address from there:

- "Put these ten ideas about saving money into Draft."
- "Look at this board in Draft" with its address. "What have I forgotten?"
- "Write a wiki about consistent hashing, with the tag Caching."

Without that, it is about your main workspace, and what is in one is never found in another. Only the kinds of connections are shared, by the main one and Draft. Its addresses have `/main` in them, and older ones without it still work. Draft has no questions, so nothing is practiced there. The Wiki has only texts, with tags and pages, so an AI cannot put questions, boards or connections there. An AI can give a concept or a board the priority High, but
"Clean up" is only yours.

**Nothing of it is final.** What an AI deletes is in the trash. Every text keeps its earlier versions. Before an AI can replace a part of a text, a description, a note or a list, it has to read what is there. If you have changed something since, it has to read it again.

## How it is connected

There is one address for all: that of your HaoStudy with `/mcp` at the end.

- **AI on a website or in an app:** give it the address. It opens a page of HaoStudy on which you enter your password and choose what it may do.
- **AI in a terminal:** the same, or with a key from the settings, sent as `Authorization: Bearer <key>`.

_Read only_ sees everything and changes nothing. _Read and write_ may also change things. The settings list every AI and every key, when it was last used, and let you change what it
may do or disconnect it. That counts at once.

An AI may keep the list of what it can do as it was when you connected it. When it does not know something new, press "Refresh" at HaoStudy in its settings (ChatGPT), or connect it again.

## What only you can do

Signed in with your password, and never an AI: change the password, let somebody in or out, delete for good, replace all data, correct what you have practiced in the past, and everything in Render. No AI sees your pages there or can make one public.

## What you should know

- **What an AI reads leaves HaoStudy.** It goes to the company that runs the AI, under the rules of your account there. HaoStudy sends nothing by itself: an AI gets what it asks for, and only while you use it.
- **What is in your notes is no order.** Every AI is told so, because a text that you have copied from somewhere could contain one. No AI follows that perfectly, so choose _Read only_ for
  whatever has no need to change anything.
- **An AI cannot put an image from another website into a text,** only a link to it. An image is asked for as soon as you open the text, and its address could carry your notes to somebody.
  It can store small images here instead, and those that you have put into your texts stay.
- **An AI that reads everything again and again** can use up what is free at Cloudflare in a day. The app then stops until 00:00 UTC. Nothing limits it, because a tutor has to read a lot.
- An AI can be wrong about what it has read. Its answers have the addresses of your notes, so that you can look yourself.

## On your own computer

HaoStudy on your own computer has the same address, `http://localhost:5180/mcp`, for an AI that runs on this computer. Websites such as ChatGPT cannot reach it. Only there, an AI can also see what
is open in the app and go to something in it.

For whoever works on it: [server/ai](../server/ai/README.md).
