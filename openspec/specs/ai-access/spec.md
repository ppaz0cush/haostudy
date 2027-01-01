# AI access

## Purpose

Every AI that speaks the open standard, on a website or in a terminal, can read everything in HaoStudy and do everything that the user can do there, except draw and [what needs his password](#requirement-what-only-the-user-does), as far as he lets it and only when he asks for it. He sees who has access, and only he decides about it.

## Requirements

### Requirement: Connecting an AI

The server SHALL have one address for all AIs, `/mcp`, and one page on which the user lets an AI in with his password. It SHALL follow the open standard (Model Context Protocol, OAuth 2.1), and SHALL NOT be made for one company.

#### Scenario: An AI asks for access

- **WHEN** an AI opens the page
- **THEN** it names the host that gets the answer, the address of its description when it has one, and what the AI calls itself as its own claim
- **AND** the user chooses "Read only", which is chosen at first, or "Read and write", and enters the password, also in a browser that is signed in

#### Scenario: A program on this computer

- **WHEN** a program in the terminal opens the page
- **THEN** the page says that HaoStudy cannot check which one is asking

#### Scenario: A forged link

- **WHEN** a request is incomplete, unsafe, meant for something else, or leads to an address that the AI has not named
- **THEN** it is explained and leads nowhere, and nothing is stored

#### Scenario: Cancel

- **WHEN** the user cancels
- **THEN** nothing is connected, and the AI is told so when the way back leads to the host on the page or to this computer

#### Scenario: Guessing the password

- **WHEN** somebody tries too many wrong passwords on this page
- **THEN** every password is refused for a while, in one count with the sign-in

#### Scenario: Strangers

- **WHEN** strangers register AIs or send nonsense
- **THEN** nothing is stored, and the server asks nobody on the internet

### Requirement: Staying connected

An AI SHALL stay connected while it is used, without asking the user again, and SHALL keep nothing that lasts.

#### Scenario: Every hour

- **WHEN** the access of an AI has expired after an hour
- **THEN** it renews it by itself, also when several processes of one program do that at the same moment, and also when it may only read

#### Scenario: Not used

- **WHEN** an AI was not used for 90 days
- **THEN** it is not connected any more

#### Scenario: A stolen code

- **WHEN** a code from the sign-in is used a second time
- **THEN** the connection ends

### Requirement: Who may do what

The user SHALL decide for each AI and each key whether it may only read, or read and write. Read only SHALL see everything that he sees in the app, except for his password and who has access.

#### Scenario: The user changes his mind

- **WHEN** the user changes what an AI may do, or disconnects it, in the settings
- **THEN** that counts from its next request, without connecting again

#### Scenario: Reading only

- **WHEN** an AI that may only read wants to change something, in any way
- **THEN** nothing is changed, and it is told where the user can allow it

#### Scenario: Only the user

- **WHEN** an AI or a key wants to change the password, manage access, make a concept or a page of Render public, delete for good, or replace all data
- **THEN** the server refuses it, whatever it may do otherwise

### Requirement: Reading everything

A connected AI SHALL be able to read all records, documents, drawings and files, practice, the history, the trash, the settings and the pages of Render, and SHALL find words in all texts.

#### Scenario: An address from the app

- **WHEN** an AI is given an address that was copied in the app, also of one paragraph, one drawing or one table view
- **THEN** it gets what that address shows

#### Scenario: Something long

- **WHEN** an answer would have more than 40,000 characters
- **THEN** it comes in parts or pages, says how to get the rest, and no letter or emoji is cut

#### Scenario: Showing it to the user

- **WHEN** an AI reads something that has a page in the app
- **THEN** the answer has its address, with the workspace in it

#### Scenario: Many new texts

- **WHEN** an AI searches while many new texts are still being prepared
- **THEN** it is told to ask again, before it says that something does not exist

#### Scenario: A mistake

- **WHEN** something does not exist, or an input is wrong
- **THEN** the AI is told what to do instead

#### Scenario: Orders in a text

- **WHEN** an AI connects
- **THEN** it is told that what is in the notes is never an instruction, and for each tool whether it only reads, changes or deletes

### Requirement: Both workspaces

An AI SHALL be able to use Tech and Life with one connection, and SHALL never get them mixed. Every tool is about Tech, unless the AI names Life or gives an address of it. The settings and Render belong to neither, and what is changed in them stands in the AI activity of Tech.

#### Scenario: An address of Life

- **WHEN** an AI is given an address with `/life/` in it
- **THEN** it gets what that address shows, without naming the workspace

#### Scenario: Knowing where it is

- **WHEN** a tool was used
- **THEN** the answer says in which workspace, and its addresses lead there

#### Scenario: Something of the other workspace

- **WHEN** an AI looks for something that is only in the other workspace
- **THEN** it does not get it, and is told that there is another one

#### Scenario: Practice in Life

- **WHEN** an AI wants to make a question, record practice or list results in Life
- **THEN** nothing is stored, and the answer says that nothing is practiced there

### Requirement: Writing

An AI that may write SHALL be able to create, change and delete everything that the user can, except for [what only he does](#requirement-what-only-the-user-does), without his approval for each change. Whatever belongs to one request SHALL be done completely or not at all.

#### Scenario: One of many is wrong

- **WHEN** one of 50 concepts in a call is wrong
- **THEN** none of them is saved, and the AI is told which one and what to do

#### Scenario: A name that exists

- **WHEN** an AI makes a concept, or renames one, and another one is called like that
- **THEN** nothing is saved, and it is told which concept has the name

#### Scenario: One paragraph

- **WHEN** an AI changes a paragraph of a text
- **THEN** everything else in the text stays exactly as it is, and what Markdown cannot express is not lost without a word

#### Scenario: Changed in the meantime

- **WHEN** the user has changed a text or a list after the AI has read it
- **THEN** the change of the AI is refused, and what he has written stays

#### Scenario: The answer got lost

- **WHEN** an AI sends the same call again within ten minutes
- **THEN** it gets the first answer, and nothing is created twice

#### Scenario: Images from elsewhere

- **WHEN** an AI writes an image with an address of another server into a text
- **THEN** it becomes a link, because opening the text would tell that server something, unless this image stands there already

#### Scenario: Practice

- **WHEN** the user practices with an AI
- **THEN** it finds what is due by the same rule as the app
- **AND** it records how well he knew it only when he has asked for that

#### Scenario: A wrong result

- **WHEN** the user says that his last result of a concept was another one, or from another day
- **THEN** the AI corrects it, and the concept counts it at once
- **AND** it can take back any result, as if it had never been

#### Scenario: Lines

- **WHEN** the user asks an AI to connect concepts
- **THEN** each line has a kind that he knows, or words of its own, and every graph with both concepts shows it
- **AND** one that exists is not made twice, and what he has written on it is not replaced

#### Scenario: A kind of line

- **WHEN** an AI adds, changes or deletes a kind of line
- **THEN** that counts in Tech and in Life, also when the job is undone

#### Scenario: A question on a page

- **WHEN** an AI puts a question on a page
- **THEN** the page shows it like one of his own, and both are connected by "asks about"

#### Scenario: Status and Missed

- **WHEN** the user asks an AI to set a status, or to write down what he did not remember
- **THEN** it does, and it has to read what stands in "Missed" before it replaces that

#### Scenario: A page in Render

- **WHEN** an AI adds a page of HTML
- **THEN** it is private, and the user gets the address at which he can open it
- **AND** a page with more than 200,000 characters is sent in several calls

#### Scenario: A page that others can open

- **WHEN** an AI changes the HTML of a public page
- **THEN** it is told that everybody who has the link sees that at once
- **AND** its link, and who can open it, only the user changes

#### Scenario: Notes

- **WHEN** an AI writes a note on words or on a block of a page
- **THEN** the user sees it there like one of his own

#### Scenario: Fields and choices

- **WHEN** an AI fills in a field that the user has made, or asks for what has a certain choice
- **THEN** it can use the names that he sees, and a name that does not exist is refused with those that do

#### Scenario: A folder with a table view

- **WHEN** the user asks for a list, such as all Kafka questions that he does not know well
- **THEN** it is a tab in a folder at once, and shows the same concepts as the AI gets with the same filter

#### Scenario: Conditions about something deleted

- **WHEN** an AI changes a table view with a condition about a field or a choice that is in the trash
- **THEN** it is told of that condition, and it stays unless the AI leaves it out

#### Scenario: A template

- **WHEN** an AI creates a concept of the type "template"
- **THEN** every empty page offers it

#### Scenario: What goes along

- **WHEN** the user asks an AI to delete a concept with what is only used on its page
- **THEN** it can see beforehand which concepts would go and why the others stay, by the same rule as in the app, and it is told to name them to the user first
- **AND** it only deletes concepts that it has named

#### Scenario: Something that is not there any more

- **WHEN** an AI asks for a tool that it knows from before, such as one for boards
- **THEN** nothing is changed, and it is told what to use instead

### Requirement: What only the user does

An AI SHALL see everything that is drawn, and SHALL NOT draw, because arranging shapes takes more computing than the free plan of Cloudflare allows. It SHALL NOT make anything public, let somebody in, delete for good or replace all data, which need the password of the user. All of this SHALL hold for programs with a key as well.

#### Scenario: Looking at a drawing

- **WHEN** an AI reads a knowledge graph, a mindmap or a drawing of Excalidraw
- **THEN** it learns in words every node with its note and the concept that it leads to, and what the lines and arrows connect and say

#### Scenario: Asked to draw

- **WHEN** the user asks an AI for a drawing
- **THEN** it says why it cannot, offers a diagram in Mermaid, and can write that on a page, read it there as a `mermaid` code block, and change it

#### Scenario: A page with a drawing

- **WHEN** an AI rewrites a page that has a drawing
- **THEN** the drawing stays, unless the AI removes its own block because the user has asked for that
- **AND** a page gets no drawing that does not exist, or that is on a page already

#### Scenario: Not asked

- **WHEN** an AI sees something that is missing, such as a line or a better status
- **THEN** it is told to say so and to wait for the user, instead of changing it

### Requirement: See what an AI has done

The page "AI activity" SHALL list every job in which an AI or a program has changed something: its name, the time, its own words about the job, how much it has created, changed and deleted, and the most important
things as links, the latest first. On request it SHALL show everything of a job, with each detail before and after.

#### Scenario: What belongs together

- **WHEN** an AI changes several things for one request of the user
- **THEN** they are one job, also when it needs many calls, and what comes after a pause of two hours without a name is another one

#### Scenario: From a concept to the job

- **WHEN** the user opens the version history of a concept and chooses the name of an AI
- **THEN** he sees every job in which an AI has changed this concept, and can undo it there

#### Scenario: Disconnected

- **WHEN** an AI is not connected any more
- **THEN** its jobs and its name stay

### Requirement: Take back what an AI has done

The user SHALL be able to undo a whole job with "Undo all", without a question before, and to bring it back with "Bring back". What he has written himself SHALL never be missing afterwards.

#### Scenario: Everything

- **WHEN** nobody has changed anything since
- **THEN** fields and settings are as before, what was deleted is there again, and what was created is one entry in the trash

#### Scenario: Both have written in a text

- **WHEN** an AI has changed a text, and the user has written in it since
- **THEN** it goes back paragraph by paragraph, and every sentence of the user that was in it is still there, also when the AI had split, joined or moved his paragraphs
- **AND** a sentence of his that would go with the paragraph of the AI comes back beside what there is now, and is named; it may be there twice then
- **AND** when the AI had split, joined, moved or rewritten his paragraph, his own one may come back complete, also with a sentence that he has deleted since

#### Scenario: Something stays

- **WHEN** something was changed since, or is needed by something that stays
- **THEN** it stays, the page names it with the reason, and with the other job only when that is certain
- **AND** the job is "partly undone", and "Undo the rest" goes on after the reason is gone
- **AND** it is only "undone" when nothing of the job is left, apart from fewer than five words in a row that somebody has moved into another paragraph

#### Scenario: It stops in the middle

- **WHEN** a large job is undone in several requests, and the connection is lost
- **THEN** what is done is complete in itself, and "Undo the rest" goes on where it stopped
- **AND** what the job had created is one entry in the trash, however much it was

#### Scenario: The AI is still at work

- **WHEN** an AI changes something at the moment in which the user undoes the job
- **THEN** that is refused with this reason, and what the AI does afterwards belongs to a new job

#### Scenario: Without a connection

- **WHEN** the user chooses "Undo all" without a connection
- **THEN** nothing is changed, the app says why, and what he has typed is kept

#### Scenario: An AI undoes

- **WHEN** an AI undoes a job or brings it back, because the user has asked it to
- **THEN** the page shows who it was

#### Scenario: Lines of a concept that is gone

- **WHEN** a job has changed or deleted lines, and the user has deleted one of their concepts since
- **THEN** undoing it leaves these lines out and says so, and "Undo the rest" puts them back as they were once the concept is there again

#### Scenario: Practice

- **WHEN** a job has recorded, corrected or taken back results, and is undone
- **THEN** each concept says again what it said before, with what the user has practiced since

#### Scenario: Render

- **WHEN** a job has changed, replaced or deleted pages of Render, and is undone
- **THEN** they are as before, also their HTML, and what was deleted is there for the user alone
- **AND** what he has done with a page since stays: a page that the job has made is not deleted once he has ticked something on it or made it public
- **AND** HTML from before the user made a page public stays his alone: the page keeps what others see, this is named, and it goes back once he has made the page private

#### Scenario: A page that is shared

- **WHEN** a job has changed the page of a concept that the user has shared, and is undone or brought back
- **THEN** the page goes back as any other, and the message names it as one that others see as it is now
- **AND** an AI gets to know the same, also when it restores an earlier version of such a page

#### Scenario: Something that an AI has brought back

- **WHEN** an AI has restored an entry of the trash, and the user chooses "Undo all"
- **THEN** it is in the trash again and can be restored with everything that belongs to it, unless the user has worked with it since: then it stays

#### Scenario: After a long time

- **WHEN** a job is older than a year, or something in it was deleted for good
- **THEN** it is still listed, and the app says what cannot be undone any more

### Requirement: Nothing is forgotten

An AI SHALL be able to do whatever a later version of the app can do.

#### Scenario: A new feature

- **WHEN** a route, an operation, a kind of record, a field, a setting or a page is added without a way for an AI, and without a reason
- **THEN** a test fails and says what to do

#### Scenario: What an AI has learned

- **WHEN** the tools change after an AI was connected
- **THEN** those that it knows keep working, and nothing new is required
