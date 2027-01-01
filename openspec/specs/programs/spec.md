# Programs and AI agents

## Purpose

A script or an agent in a terminal can do with a key what the user can do in the app, except [what only he does](../ai-access/spec.md#requirement-what-only-the-user-does) and what is in [Render](../render/spec.md), without a browser, and without costing the user any knowledge. AIs that are connected use the same rules through tools: [AI access](../ai-access/spec.md).

## Requirements

### Requirement: Everything the app can do

The server SHALL let a program with a key read and search everything, and create, change and delete concepts with their pages, topics, fields and choices, folders and table views, SHALL let it record practice, and SHALL apply the same rules as the app. Drawings, lines and their kinds can only be read, and so can the status of a concept and what the user has missed.

#### Scenario: One concept with everything

- **WHEN** a program asks for a concept
- **THEN** it gets its page, fields, topics, lines and the places where it appears with one request

#### Scenario: Searching

- **WHEN** a program searches for words that only occur in a text or a drawing, with or without accents
- **THEN** the concept it belongs to is found, with the passage, and with the address of its block
- **AND** what is saved a moment earlier is found as well

#### Scenario: What mentions a concept

- **WHEN** a program asks what mentions a concept
- **THEN** it gets every concept whose page links to it or has it in a drawing, with the blocks

#### Scenario: What was changed lately

- **WHEN** a program or an AI asks for the concepts that were changed, created or practiced in the last days, or from one day to another
- **THEN** it gets those that the app shows with the same filter, when it names the time zone of the user
- **AND** without a time zone, days begin and end in UTC

#### Scenario: Deleting a concept

- **WHEN** a program deletes a concept
- **THEN** its lines and results are deleted with it, and the answer names them

#### Scenario: Visible in the app

- **WHEN** a program changes something while the app is open
- **THEN** the app shows it within 10 seconds, or at once when the user comes back to it, and the history names the key as the author
- **AND** the user finds it in "AI activity", and can take it back there

#### Scenario: Life

- **WHEN** a program puts `/life` in front of the path of a route
- **THEN** the route is about Life, and knows nothing of Tech
- **AND** a question or a result is refused with the reason

#### Scenario: Tech

- **WHEN** a program asks for a route without anything in front of its path
- **THEN** it is about Tech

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

A program SHALL be able to bring back an entry of the trash, an earlier version of a text, and earlier values of a record, by the same rules as the app.

#### Scenario: A name that exists

- **WHEN** a program makes a concept with the name of another one, or renames one to it, also for two in one call
- **THEN** the server refuses all of it, and says which concept has the name

#### Scenario: An entry of the trash

- **WHEN** a program restores a deleted concept
- **THEN** its page with its drawings, its lines and its results are back, and the answer names what could not come back and why

#### Scenario: An earlier text

- **WHEN** a program restores an earlier version of a text
- **THEN** the present one is a version in its history, and the drawings on the page stay as they are
- **AND** it is refused when other drawings were on the page at that time
- **AND** an AI has to say which present one it has read, so that nothing is replaced that the user has written since

#### Scenario: A line on its own

- **WHEN** a program wants to restore a line that the user has deleted on its own, or a kind of line
- **THEN** the server refuses it, because only the user makes lines

#### Scenario: Practice

- **WHEN** a program wants to restore practice alone
- **THEN** the server refuses it, because practice comes back only together with its concept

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
