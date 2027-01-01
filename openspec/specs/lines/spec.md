# Lines

## Purpose

A line says how two concepts relate. It exists once, and every knowledge graph that has both concepts shows it. An AI makes one [when he asks for it](../ai-access/spec.md#requirement-writing).

## Requirements

### Requirement: Making a line

The user SHALL be able to connect two concepts in a knowledge graph, in a mindmap, while exploring and on the page of a concept. A line has a kind from a list, such as "uses", or words of his own, a direction where that makes sense, and perhaps a note.

#### Scenario: In a graph

- **WHEN** the user draws an arrow from one concept to another
- **THEN** he chooses a kind or writes his own words, and both pages show the line

#### Scenario: On a page

- **WHEN** the user chooses "Add a line" on the page of a concept and then another concept
- **THEN** every graph that has both shows it

#### Scenario: The same again

- **WHEN** two concepts are connected already with this kind in this direction
- **THEN** there is no second one, and other kinds between them are possible

#### Scenario: Two lines become the same

- **WHEN** a line gets the kind, the direction or the end that another line between these two concepts has already, also because its kind was deleted
- **THEN** one of them stays, with the notes of both and the words that the user has written on it

#### Scenario: A question on a page

- **WHEN** the user puts a question on a page with "/"
- **THEN** there is a new concept of the type "question", and a line "asks about" from it to the concept of this page
- **AND** deleting the block leaves the question

### Requirement: Seen from both sides

The page of a concept SHALL list its lines in both directions, each in the words of this side, and lead to the other concept.

#### Scenario: The other side

- **WHEN** Service "uses" Pod
- **THEN** the page of Pod says "used by Service"

### Requirement: Deleting a line

Deleting a line SHALL delete it in every graph, and Undo SHALL bring it back. Deleting a concept SHALL take its lines along.

#### Scenario: Only in one graph

- **WHEN** the user wants a line to be gone in one graph only
- **THEN** "Hide here" does that

### Requirement: Kinds of line

The user SHALL be able to add, rename, color, order and delete kinds in the settings, with words for both directions. Tech and Life SHALL have the same kinds: every change counts in both in the same step, also when it is undone or brought back. Only "asks about" is for questions, so Life does not have it.

#### Scenario: Delete a kind

- **WHEN** the user deletes a kind that is used
- **THEN** the app asks before, and says how many lines there are in Tech and how many in Life
- **AND** the lines of both stay and become "related to", which cannot be deleted

#### Scenario: Bring a kind back

- **WHEN** a deleted kind returns, by undo or from the trash of either workspace
- **THEN** it is in both again, and the lines of both have it again, except those that were changed since

#### Scenario: A change in the other workspace

- **WHEN** Life is open in another tab while the user adds, renames or moves a kind in Tech
- **THEN** that tab shows it like every other change from elsewhere

#### Scenario: The lists differ

- **WHEN** the app is opened and the kinds of both workspaces are not the same, for example after a backup of one was restored
- **THEN** what only one has comes to the other, and of two versions of one kind the one that was changed last counts
- **AND** the other version is in the history

#### Scenario: His own words

- **WHEN** a kind is renamed or deleted
- **THEN** the words and the note that he has written on a line stay as they are
