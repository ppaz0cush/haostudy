# Lines

## Purpose

A line says how two concepts relate. It exists once, every knowledge graph that has both concepts shows it, and only the user makes it.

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

The user SHALL be able to add, rename, color, order and delete kinds in the settings, with words for both directions. Each workspace has its own.

#### Scenario: Delete a kind

- **WHEN** the user deletes a kind that is used
- **THEN** its lines stay and become "related to", which cannot be deleted
