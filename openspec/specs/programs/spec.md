# Programs and AI agents

## Purpose

A script or an agent in a terminal can do with a key what the user can do in the app, except drawing and what is in [Render](../render/spec.md), without a browser, and without costing the user any knowledge. AIs that are connected use the same rules through tools: [AI access](../ai-access/spec.md).

## Requirements

### Requirement: Everything the app can do

The server SHALL let a program with a key read and search everything, and create, change and delete concepts, topics, pages, kinds of connections, questions, reviews, texts, templates and saved views, and SHALL apply the same rules as the app. Of boards it can only change what is said about them, and delete them. What is on a board, drawings, connections and attempts can only be read.

#### Scenario: One concept with everything

- **WHEN** a program asks for a concept
- **THEN** it gets its text, connections, boards and questions with one request

#### Scenario: Searching

- **WHEN** a program searches for words that only occur in a text or a drawing, with or without accents
- **THEN** the concept or question it belongs to is found, with the passage, and with the address of its block
- **AND** what is saved a moment earlier is found as well

#### Scenario: What mentions a concept

- **WHEN** a program asks what mentions a concept or a question
- **THEN** it gets every concept and question whose text links to it, with the blocks that contain the link

#### Scenario: What was changed lately

- **WHEN** a program or an AI asks for the concepts, questions or boards that were changed or created in the last days, or from one day to another
- **THEN** it gets those that the app shows with the same filter, when it names the time zone of the user
- **AND** without a time zone, days begin and end in UTC

#### Scenario: Deleting a concept

- **WHEN** a program deletes a concept
- **THEN** its connections and its places on boards are deleted with it, its questions stay, and the answer names all of that

#### Scenario: Visible in the app

- **WHEN** a program changes something while the app is open
- **THEN** the app shows it within 10 seconds, or at once when the user comes back to it, and the history names the key as the author
- **AND** the user finds it in "AI activity", and can take it back there

#### Scenario: Draft

- **WHEN** a program puts `/draft` in front of the path of a route
- **THEN** the route is about [Draft](../draft/spec.md), and knows nothing of the other workspaces

#### Scenario: The Wiki

- **WHEN** a program puts `/wiki` in front of the path of a route
- **THEN** the route is about the Wiki, and knows nothing of the others
- **AND** a question, a board, a connection, or a page or view of them is refused with the reason

#### Scenario: The main workspace

- **WHEN** a program asks for a route without anything in front of its path, as before the pages of the app were under `/main`
- **THEN** it gets the same as ever

### Requirement: Understandable without anything else

The server SHALL offer an OpenAPI document that explains every route, parameter and field to somebody who has never seen the app, with examples, and SHALL say in every error what to do differently.

#### Scenario: A wrong value

- **WHEN** a program sends a field or a value that does not exist
- **THEN** nothing is changed, and the error names the field and what is allowed

### Requirement: Texts lose nothing

The server SHALL never remove something from a text by accident. Whoever changes one paragraph SHALL not touch the others.

#### Scenario: Markdown cannot express it

- **WHEN** a program wants to replace something with Markdown that has a color, a width or another detail that Markdown does not know
- **THEN** the server refuses that and names the blocks, unless the program says that the details may go

#### Scenario: Replacing a whole text

- **WHEN** a program wants to replace a text without saying which version it has read
- **THEN** the server refuses that

#### Scenario: Content from a newer version of the app

- **WHEN** a text contains a kind of block that the server does not know
- **THEN** it stays as it is, whatever is changed next to it

#### Scenario: Taking a change back

- **WHEN** a program has changed or removed blocks
- **THEN** the answer contains them as they were, and they can be sent again

### Requirement: Nothing for good

A program SHALL not be able to do anything that the user cannot undo, even when it was misled by a text that it has read.

#### Scenario: A program wants to delete for good

- **WHEN** a program with a key empties the trash, replaces all data at once, or deletes earlier data
- **THEN** the server refuses it, and only somebody who has signed in with the password can do that

#### Scenario: A program changes a text again and again

- **WHEN** a program changes a text several times on one day, and the user notices it a week later
- **THEN** what the user had written last is still among the earlier versions

### Requirement: Bringing back

A program SHALL be able to bring back an entry of the trash, an earlier version of a text or a drawing, and earlier values of a record, by the same rules as the app.

#### Scenario: An entry of the trash

- **WHEN** a program restores a deleted concept
- **THEN** its text, its connections, its places on boards and the links of its questions are back, and the answer names what could not come back and why

#### Scenario: An earlier text

- **WHEN** a program restores an earlier version of a text or a drawing
- **THEN** the present one is a version in its history
- **AND** an AI has to say which present one it has read, so that nothing is replaced that the user has written since

#### Scenario: Practice

- **WHEN** a program wants to restore practice alone, or an earlier state of an attempt
- **THEN** the server refuses it, because practice comes back only together with its question

#### Scenario: Very much at once

- **WHEN** an entry of the trash has more than 500 records
- **THEN** the server refuses it, changes nothing, and says that the user can restore it in the app

### Requirement: Several authors at once

The server SHALL combine changes of programs with those of the user and of each other.

#### Scenario: Somebody else saves at the same moment

- **WHEN** something is saved between reading and writing of one request
- **THEN** the request is carried out with the new state, and the program does not notice

#### Scenario: A change that depends on what was read

- **WHEN** a program sends the version that it has read, and the record was changed since
- **THEN** nothing is changed, and the program is told to read it again

#### Scenario: An answer gets lost

- **WHEN** a program repeats a request with the same key for repeating
- **THEN** it gets the first answer, and nothing is created twice
