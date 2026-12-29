# AI and HaoStudy

ChatGPT, Claude, Gemini, Grok, Copilot and every other AI that speaks the open standard _Model Context Protocol_ can use what is in HaoStudy. None of them is built
in, so you can change to another one at any time.

## What an AI can do

**Read everything that you see in the app:** concepts, questions, boards and drawings, connections, topics, subpages, templates, saved views, files, your practice and what you wrote from memory, the
history, the trash and the settings. Ask it in your own words, for example:

- "What do I know about Kafka, and what is it connected with?"
- "Which questions should I practice today? Ask me one after the other."
- "What did I delete last week?"
- "Look at this" together with an address that you have copied in the app. Addresses of one paragraph work, too.

It finds only what is saved on the server. What you have written without a connection arrives there when you are online again.

**Change what you ask it to change,** if you have let it _read and write_. For example:

- "Create a complete graph about Kafka consumer groups on a new board." It uses the concepts again that you have already, and arranges the board.
- "Add a paragraph about rebalancing to my concept Consumer group."
- "Make five interview questions about Redis with answers."
- "Ask me my weakest questions, and note how well I have answered."
- "Save a view with all Kafka questions that I have not practiced for a month."
- "Bring back the concept that I deleted yesterday." Or: "How was this text last week? I want it back."
- "Draw how a consumer group reads three partitions, below the text of my concept."
- "Draw on a new board how Kafka works, and link each part to my concept about it."
- "Group my Kafka board in frames: producers, brokers, consumers."
- "Make HaoStudy light."

It can create, change and delete concepts, questions, connections and their kinds, boards with frames, topics, subpages, templates and saved views, write texts, add files up to about 700 kB, record practice, choose settings, and
bring back what is in the trash or in the history. It also makes drawings in your texts and changes parts of those that you have made; everything else in them stays as it is. The same goes for boards that are drawings: it reads every shape with its words, its place, what the arrows connect and
what it leads to, without a screenshot. It cannot see what is in an image, and it can only read drawings of more than about 110 shapes. What is open in the app shows the changes by itself, within ten seconds, or at once when you come back to it.

**Nothing of it is final.** What an AI deletes is in the trash. Every text keeps its earlier versions. Before an AI can replace a part of a text, a description, a note or a list, it has to read what is there. If you have changed something since, it has to read it again.

## How it is connected

There is one address for all: that of your HaoStudy with `/mcp` at the end.

- **AI on a website or in an app:** give it the address. It opens a page of HaoStudy on which you enter your password and choose what it may do.
- **AI in a terminal:** the same, or with a key from the settings, sent as `Authorization: Bearer <key>`.

_Read only_ sees everything and changes nothing. _Read and write_ may also change things. The settings list every AI and every key, when it was last used, and let you change what it
may do or disconnect it. That counts at once.

## What only you can do

Signed in with your password, and never an AI: change the password, let somebody in or out, delete for good, replace all data, and correct what you have practiced in the past.

## What you should know

- **What an AI reads leaves HaoStudy.** It goes to the company that runs the AI, under the rules of your account there. HaoStudy sends nothing by itself: an AI gets what it asks for, and only while you use it.
- **What is in your notes is no order.** Every AI is told so, because a text that you have copied from somewhere could contain one. No AI follows that perfectly, so choose _Read only_ for
  whatever has no need to change anything.
- **An AI cannot put an image from another website into a text,** only a link to it. An image is asked for as soon as you open the text, and its address could carry your notes to somebody.
  It can store small images here instead, and those that you have put into your texts stay.
- An AI can be wrong about what it has read. Its answers have the addresses of your notes, so that you can look yourself.

## On your own computer

HaoStudy on your own computer has the same address, `http://localhost:5180/mcp`, for an AI that runs on this computer. Websites such as ChatGPT cannot reach it. Only there, an AI can also see what
is open in the app and go to something in it.

For whoever works on it: [server/ai](../server/ai/README.md).
