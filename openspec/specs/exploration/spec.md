# Exploration

## Purpose

Shows which lines lead from a concept to others, whatever drawings they are on, step by step, without showing everything at once.

## Requirements

### Requirement: Surroundings of a concept

The app SHALL show the concepts that have lines to a chosen concept, up to four steps away. The menu of a concept and every concept that Ctrl+K finds SHALL lead there.

#### Scenario: Across all drawings

- **WHEN** the user explores a concept
- **THEN** concepts from other drawings and from no drawing at all are shown

#### Scenario: No line

- **WHEN** the user explores a concept without lines
- **THEN** it is shown alone, with one sentence that says so and how to draw one

#### Scenario: Too many

- **WHEN** there are more concepts than can be read at once
- **THEN** the closest and best connected ones are shown, and the total is stated

### Requirement: Narrowing

The app SHALL filter an exploration by direction, by kind of line, and by the words that the user has written on lines.

#### Scenario: Incoming only

- **WHEN** the user chooses "Incoming"
- **THEN** only concepts whose line points towards the explored one are followed

#### Scenario: Labels of the user

- **WHEN** the user has written words of his own on lines and opens the filter for kinds
- **THEN** each label in the present picture is listed once below the kinds, whether it is written with capitals or not
- **AND** choosing it shows only lines with this label, together with those of the chosen kinds
- **AND** a line with a label is still found by its kind

### Requirement: Progressive steps

The app SHALL let the user expand or hide single concepts and make another concept the center.

#### Scenario: Expand

- **WHEN** a concept is expanded
- **THEN** its further lines appear, cover nothing, and everything that was visible keeps its place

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

Exploring SHALL change no drawing and no concept, unless the user draws a line or changes a concept himself.

#### Scenario: A line

- **WHEN** the user draws a line while exploring
- **THEN** it is a line like every other one, and every graph that has both concepts shows it

### Requirement: Keys while exploring

The app SHALL apply keys to the selected concepts wherever the focus is, except in the side panel.

#### Scenario: Focus in the panel

- **WHEN** a concept is selected in the graph and the user presses Delete on a button in the side panel
- **THEN** the concept stays in the graph
- **AND** Escape closes the panel and keeps the selection
