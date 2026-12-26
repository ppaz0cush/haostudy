# Exploration

## Purpose

Shows how a concept or a question is connected across all boards, step by step, without showing everything at once.

## Requirements

### Requirement: Surroundings of a concept

The app SHALL show the concepts connected to a chosen concept regardless of boards, up to four steps away.

#### Scenario: Across boards

- **WHEN** the user explores Rate Limiting from a Redis board
- **THEN** connected concepts from other boards and from no board at all are shown

#### Scenario: Too many

- **WHEN** there are more concepts than can be read at once
- **THEN** the closest and best connected ones are shown, and the total is stated

### Requirement: Narrowing

The app SHALL filter an exploration by direction, by kind of connection, and by the labels that the user has written on connections.

#### Scenario: Incoming only

- **WHEN** the user chooses "Incoming"
- **THEN** only concepts whose connection points towards the explored one are followed

#### Scenario: Labels of the user

- **WHEN** the user has written labels of his own on connections and opens the filter for kinds
- **THEN** each label in the present picture is listed once below the kinds, whether it is written with capitals or not
- **AND** choosing it shows only connections with this label, together with those of the chosen kinds
- **AND** a connection with a label is still found by its kind

### Requirement: Progressive steps

The app SHALL let the user expand or hide single concepts and make another concept the center.

#### Scenario: Expand

- **WHEN** a concept is expanded
- **THEN** its further connections appear, cover nothing, and everything that was visible keeps its place

#### Scenario: Go back

- **WHEN** the user has moved on to another concept and presses the browser's back button
- **THEN** the previous exploration is shown as it was

### Requirement: Undo while exploring

The app SHALL undo and redo expanding, hiding, moving and starting over together with the changes to the knowledge itself, newest first, and SHALL say what was undone or redone.

#### Scenario: Undo hiding

- **WHEN** the user renames a concept, hides another one while exploring, and presses Ctrl+Z
- **THEN** the hidden concept is back at its place, and the new name stays until Ctrl+Z is pressed again

#### Scenario: Redo ends with something new

- **WHEN** the user undoes a step while exploring and then does something new, in the exploration or to the knowledge
- **THEN** the undone step cannot be redone there any more

### Requirement: Leaving without traces

The app SHALL not change any board while exploring, and SHALL offer the way back to the board the user came from.

#### Scenario: Keep the result

- **WHEN** the user saves an exploration
- **THEN** a new board contains the visible concepts in the same arrangement

### Requirement: Keys while exploring

The app SHALL apply keys to the selected concepts wherever the focus is, except in the side panel.

#### Scenario: Focus in the panel

- **WHEN** a concept is selected in the graph and the user presses Delete on a button in the side panel
- **THEN** the concept stays in the graph
- **AND** Escape closes the panel and keeps the selection

### Requirement: Graph of a question

The app SHALL show a question together with the concepts it is about and the connections between them, and let the user explore further from there.

#### Scenario: Open

- **WHEN** the user chooses "Open graph" on a question
- **THEN** the question is in the center, surrounded by all its concepts, whatever direction or kind of connection is chosen

#### Scenario: One direction only

- **WHEN** the user explores a concept
- **THEN** the questions about it are not drawn

#### Scenario: Answer stays hidden

- **WHEN** the user opens the question from the graph
- **THEN** its answer is hidden until it is asked for

#### Scenario: Nothing linked

- **WHEN** a question has no related knowledge
- **THEN** the graph offers to link some
