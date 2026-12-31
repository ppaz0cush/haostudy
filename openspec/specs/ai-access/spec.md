# AI access

## Purpose

Every AI that speaks the open standard, on a website or in a terminal, can read everything in HaoStudy and change everything except what is drawn, as far as the user lets it. [Render](../render/spec.md) is closed for it. He sees who has access, and only he decides about it.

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

- **WHEN** an AI or a key wants to change the password, manage access, delete for good, replace all data, or change practice from the past
- **THEN** the server refuses it, whatever it may do otherwise
- **AND** a key from before this rule can still correct practice from the past

### Requirement: Reading everything

A connected AI SHALL be able to read all records, documents, drawings and files, practice, the history, the trash and the settings, and SHALL find words in all texts.

#### Scenario: An address from the app

- **WHEN** an AI is given an address that was copied in the app, with `/main/` in it or from before it had that
- **THEN** it gets what that address shows, and the passage if it names one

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

### Requirement: All workspaces

An AI SHALL be able to use the main workspace, [Draft](../draft/spec.md) and the [Wiki](../wiki/spec.md) with one connection, and SHALL never get them mixed. Every tool is about the main one, unless the AI names another one or gives an address of it. Questions, practice, the settings and what is on the screen are only in the main one, except for the templates of the search, which each of them has. Boards and connections are not in the Wiki.

#### Scenario: An address of Draft

- **WHEN** an AI is given an address with `/draft/` in it
- **THEN** it gets what that address shows, without naming the workspace

#### Scenario: Knowing where it is

- **WHEN** a tool was used in Draft
- **THEN** the answer says so, and its addresses lead to Draft

#### Scenario: Something of another workspace

- **WHEN** an AI looks for something that is only in another workspace
- **THEN** it does not get it, and is told that there are others

#### Scenario: What the Wiki does not have

- **WHEN** an AI wants to store or list questions, boards or connections in the Wiki
- **THEN** nothing is stored, and the answer says that the Wiki is only for texts

### Requirement: Writing

An AI that may write SHALL be able to create, change and delete everything that the user can, except for what is drawn, without his approval for each change. Whatever belongs to one request SHALL be done completely or not at all.

#### Scenario: One of many is wrong

- **WHEN** one of 50 concepts in a call is wrong
- **THEN** none of them is saved, and the AI is told which one and what to do

#### Scenario: One paragraph

- **WHEN** an AI changes a paragraph of a text
- **THEN** everything else in the text stays exactly as it is, and what Markdown cannot express is not lost without a word

#### Scenario: Changed in the meantime

- **WHEN** the user has changed a text, a description or a list after the AI has read it
- **THEN** the change of the AI is refused, and what he has written stays

#### Scenario: The answer got lost

- **WHEN** an AI sends the same call again within ten minutes
- **THEN** it gets the first answer, and nothing is created twice

#### Scenario: Images from elsewhere

- **WHEN** an AI writes an image with an address of another server into a text
- **THEN** it becomes a link, because opening the text would tell that server something, unless this image stands there already

#### Scenario: Practice

- **WHEN** the user practices with an AI
- **THEN** it can record how well he has answered, and can change nothing from the past

#### Scenario: A saved view

- **WHEN** the user asks for a view, such as all Kafka questions that he has not practiced for a month
- **THEN** it is a tab of the page at once, and what the page could not show is refused with a sentence that says what there is

#### Scenario: A view that is open

- **WHEN** an AI changes or deletes the view that the user has open
- **THEN** he keeps seeing what he saw, and "Reset" takes over the saved one

#### Scenario: A template

- **WHEN** an AI creates a template
- **THEN** every empty text offers it, and a text that was started with it stays when the template is undone

#### Scenario: A template of the search

- **WHEN** the user asks an AI to save filters of the search under a name, for the main workspace or for Draft
- **THEN** the search offers them there, the AI activity names what they are in words, and "Undo all" takes them back

### Requirement: Only the user draws

An AI SHALL see everything that is drawn, and SHALL NOT draw: it cannot create boards, place concepts or frames on them, change a drawing, or create, change or delete connections between concepts. The user does all of this himself, because he learns by it, and the AI guides him.

#### Scenario: Looking at a board

- **WHEN** an AI reads a board that is a graph
- **THEN** it learns every concept on it with its place and its frame, and what connects them

#### Scenario: Looking at a drawing

- **WHEN** an AI reads a drawing in a text, or a board that is a drawing
- **THEN** it learns every shape with its words, place and frame, what the arrows connect, the title of what each shape leads to, and what is there that it cannot be told

#### Scenario: Asked to draw

- **WHEN** an AI wants to draw or to connect concepts, also with a tool that it knows from before
- **THEN** nothing is changed, and it is told that only the user does this and how it can help him

#### Scenario: Trying out the app

- **WHEN** an AI is connected to the copy of the app for development, whose content belongs to nobody
- **THEN** it can draw there, so that boards can be tried out
- **AND** neither the website nor the app on the computer of the user has this tool

#### Scenario: What is said about a board

- **WHEN** the user asks an AI to rename a board, or to change its description, priority, topics or pages, or to delete it
- **THEN** it does so, and nothing on the board changes

#### Scenario: A board with its concepts

- **WHEN** the user asks an AI to delete a board with everything on it
- **THEN** it can see beforehand which concepts would go and why the others stay, by the same rule as in the app, and it is told to name them to the user first
- **AND** it only deletes concepts that it has named, and leaves out those that something needs in the meantime
- **AND** a concept of the board that would go as well, but that it has not named, because it came later or the user wants to keep it, keeps what it is connected with and what its text links to
- **AND** what is too much to be restored at once is refused, with the way to do it in the app

#### Scenario: Drawn by an AI before

- **WHEN** the user undoes a job in which an AI has drawn, from before this rule
- **THEN** that is taken back like everything else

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
- **THEN** fields, settings and places are as before, what was deleted is there again, and what was created is one entry in the trash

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
- **AND** it can neither undo practice nor bring back what the user has undone himself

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

### Requirement: Looking at the app together

On the user's own computer, an AI SHALL be able to learn what is on the screen, and to open an item or a page in the tab that the user has used last. That SHALL change only what is displayed. On the website, these tools SHALL not exist.

#### Scenario: The screen

- **WHEN** an AI asks what the user sees
- **THEN** it gets the address, the visible text, what is selected on a board, and which drawing is open, and never a password or a new key

#### Scenario: While drawing or writing

- **WHEN** a drawing is open, or the cursor is in a field or an editor of the window in which the user is working
- **THEN** nothing is opened, the AI is told why, and what the user types goes on arriving there

#### Scenario: Left in the middle of a sentence

- **WHEN** the user started to write something, went to another window such as a terminal, and the AI opens a page
- **THEN** the page is opened, and what was written is kept

#### Scenario: No tab can answer

- **WHEN** no tab is open or awake, or it is from before an update, or it is signed out
- **THEN** another one is asked, and if there is none, the AI is told within seconds what the user has to do

#### Scenario: A tab closes in the middle of a call

- **WHEN** a tab is closed after it began to carry out a call
- **THEN** the call is not repeated in another tab, and the AI is told that it may have been carried out
