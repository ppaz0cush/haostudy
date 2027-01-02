# Sharing

## Purpose

The user can show the page of a single concept to others, by a link and without a password. Everything is private until he does that, and only he does.

## Requirements

### Requirement: Sharing a concept

The app SHALL offer "Share" in the menu of a concept, on its page, in the side panel and in every table, for one concept at a time. Sharing SHALL copy the link `https://render.<name>.workers.dev/<id of the concept>` and say in one sentence that everybody who has it can read the page, also what is
written there later. No AI and no program SHALL be able to share something or to stop that. An AI that reads or changes the page of a shared concept SHALL be told that others can read it.

#### Scenario: A shared concept says so

- **WHEN** a concept is shared
- **THEN** "Shared" stands at the top of its page and in the side panel, with "Copy link" and "Stop sharing"
- **AND** the menu of the concept has the same two
- **AND** it is in the list of [Render](../render/spec.md), which can end it as well

#### Scenario: Stopping, and sharing again

- **WHEN** the user presses "Stop sharing"
- **THEN** the link leads nowhere at once, and the message offers to share it again
- **AND** the same link works when he does

#### Scenario: A cropped picture

- **WHEN** a drawing on the page has a picture of which only a part is shown
- **THEN** the message about sharing says that others could see the rest as well

#### Scenario: Something is not saved yet

- **WHEN** the user presses "Share" while a change is not on the server, for example without a connection
- **THEN** nothing becomes public, and the app says why

### Requirement: What others see

Everybody who has the link SHALL see the page as it is saved at that moment, read-only: the name, the text with tables, columns, images, files and callouts, Mermaid, the drawings, and the notes of the user. It SHALL be light or dark as the computer of the visitor, and nothing of the app SHALL be around it.

#### Scenario: A change

- **WHEN** the user has written something, and it is saved
- **THEN** whoever opens or reloads the link sees it

#### Scenario: A drawing

- **WHEN** a visitor clicks on a drawing
- **THEN** he sees it in the whole window in its own size
- **AND** a mindmap is completely unfolded there, because he cannot open a branch

#### Scenario: A line that is drawn elsewhere

- **WHEN** the user draws a line between two concepts of a graph or mindmap on a shared page, on whichever page he does that
- **THEN** others see it there with its words and its note, as he does
- **AND** the app has said so when he shared the page

#### Scenario: A question on the page

- **WHEN** the page has the block of a question
- **THEN** its words are there, and not its answer

### Requirement: What others never see

The server SHALL send only what is named for strangers. Topics, status, priority, fields, results, "Missed", other names, dates, the lines that are not on a drawing of the page, earlier versions, names of files that the page does not show, and every other page SHALL NOT be sent, also not hidden in what the browser
receives. What the app gets later SHALL be missing there until somebody has decided about it.

#### Scenario: A link to another concept

- **WHEN** a text, a note, a node or a question leads to a concept that is private
- **THEN** its words are there without a link, and nothing that is sent names its id or address
- **AND** when that concept is shared as well, it leads to its public page

#### Scenario: Somebody knows the id of something else

- **WHEN** somebody asks at the public address for a file, a drawing or a text that this page does not show, or does not show any more
- **THEN** he gets the same answer as for something that does not exist

#### Scenario: Somebody asks for a private concept

- **WHEN** somebody opens the link of a concept that is private, was shared before, or never existed
- **THEN** the answer is the same for all of them, and nothing tells them apart

### Requirement: What ends it

Deleting a concept SHALL end that it is shared, and so SHALL data that take the place of all others, such as a backup that is restored. What comes back from the trash or with undo SHALL be private, and the message SHALL say so. What is shared SHALL be in no backup and in no history.

#### Scenario: Undo right after deleting

- **WHEN** the user deletes a shared concept and presses Ctrl+Z, also before anything was saved
- **THEN** the concept is there and private, and the app says that it was shared before
- **AND** it is private as well when another tab had shared it, or when the connection comes back only later

#### Scenario: Earlier data

- **WHEN** a backup was restored and the data from before are brought back
- **THEN** nothing in them is public
