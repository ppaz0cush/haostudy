# AI access

## Purpose

An AI assistant on the user's computer can read the knowledge base and show pages in it, if the user allows it.

## Requirements

### Requirement: Permission

The app SHALL give assistants access only after the user has switched it on, and only to those that know the access key.

#### Scenario: Off by default

- **WHEN** access was never switched on
- **THEN** an assistant is told how to get access and receives no data

#### Scenario: New key

- **WHEN** the user creates a new key or switches access off
- **THEN** assistants with the old key are refused at once, whatever tabs are open

#### Scenario: Other websites and computers

- **WHEN** a website or another computer sends a request
- **THEN** it is refused

#### Scenario: The key stays secret

- **WHEN** an assistant reads the settings or the page that shows the key
- **THEN** the answer does not contain it

#### Scenario: Passwords stay secret

- **WHEN** an assistant looks at the screen while the user types a password, visible or not
- **THEN** the answer does not contain it

### Requirement: Reading everything

The app SHALL let an assistant read all records, documents, drawings and files, the settings, and what is on the screen, including changes that are not saved yet.

#### Scenario: Full text

- **WHEN** an assistant searches for words that occur in a document only
- **THEN** the concept or question it belongs to is found, with the passage

#### Scenario: Same answer as the API

- **WHEN** an assistant reads an item through an open tab or through the API for programs
- **THEN** both give the same answer, include what is archived and mark it as archived, and say whether the Markdown of a text is complete

#### Scenario: What mentions it

- **WHEN** an assistant reads a concept or a question
- **THEN** it also learns which texts link to it

#### Scenario: Not saved

- **WHEN** the latest changes of the user cannot be saved, and an assistant asks for something that they may concern
- **THEN** the answer says that they are missing, and how to read them

#### Scenario: A question that cannot be answered

- **WHEN** an assistant lists a collection by topic although it has no topics, or names a topic that does not exist
- **THEN** it is told so, instead of receiving an empty list

#### Scenario: Changed elsewhere

- **WHEN** a program or another computer has changed something a moment ago, and an assistant asks for it through a tab in the background
- **THEN** the answer contains the change

#### Scenario: Nothing is disturbed

- **WHEN** an assistant reads all documents while the user is writing in one
- **THEN** the open editor stays as it is

### Requirement: Showing pages

The app SHALL let an assistant open an item or a page in the tab the user looked at last, and SHALL not let it change data. It SHALL tell the assistant for each tool whether it changes data.

#### Scenario: Open a graph

- **WHEN** an assistant opens a question as a graph
- **THEN** the tab shows it, and the assistant receives the new content of the screen

#### Scenario: While drawing

- **WHEN** a drawing is open
- **THEN** nothing is opened, and the assistant is told why and to try again later

#### Scenario: While writing

- **WHEN** the cursor is in a field or an editor of the browser window the user is working in
- **THEN** nothing is opened, the assistant is told why and to try again later, and what the user types goes on arriving there

#### Scenario: Left in the middle of a sentence

- **WHEN** the user started to write something, went to another window such as a terminal, and the assistant opens a page
- **THEN** the page is opened, and what was written is kept

### Requirement: Availability

The app SHALL answer from any open tab and explain what to do when none can answer.

#### Scenario: No tab

- **WHEN** no tab with the key is open or awake
- **THEN** the assistant is told within seconds to ask the user to open HaoStudy

#### Scenario: Not reloaded after an update

- **WHEN** the page the user looked at last is from before an update, or is signed out
- **THEN** it does not answer, another tab is asked, and if there is none, the assistant is told to ask the user to reload the page or to sign in

#### Scenario: A tab closes in the middle of a call

- **WHEN** a tab is closed after it began to carry out a call
- **THEN** the call is not repeated in another tab, and the assistant is told that it may have been carried out

#### Scenario: AI packages do not work

- **WHEN** a package that only AI access needs is broken or missing
- **THEN** the app starts and works without AI access, and the server says so in its log
- **AND** the settings say that AI access is not available, and what to do
