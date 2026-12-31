# Diagrams

## Purpose

A system is easier to understand in steps: first the overview, then the ways of reading and writing, then what happens when something fails. A diagram keeps such drawings together as layers, at the place in the text that they belong to, and explains each box in a note of its own. Text and diagram are read beside each other.

## Requirements

### Requirement: A diagram in a text

The app SHALL let the user put diagrams into every text, in every workspace: of concepts and wikis, answers, attempts, templates, and notes of boxes. A diagram SHALL have a name and one or more layers, each of which is a drawing with a name (see `documents`). It SHALL belong to its text: it is copied, deleted, restored, found and saved in backups together with it.

#### Scenario: New diagram

- **WHEN** the user chooses "Diagram" after typing "/", or "Add diagram" in the menu of a heading in the outline
- **THEN** a diagram with the name "Diagram" ("Diagram 2" if the text has one) and one empty layer "Overview" is there, and is open for drawing

#### Scenario: In the text

- **WHEN** a text with a diagram is read
- **THEN** the picture of a layer is at its place, below one line with the name of the diagram and of all its layers: "Name: Layer 1 | Layer 2"
- **AND** a click on a layer shows its picture, and a click on the picture opens the diagram
- **AND** only the arrow folds the picture, and the line stays

#### Scenario: Renaming a diagram

- **WHEN** the user double-clicks the name of a diagram in the text, in the outline or in the open diagram, presses F2 on it, or chooses "Rename" in its menu, while the page is for writing
- **THEN** a new name can be typed there, Enter stores it, Escape or an empty name leaves the one from before, and it can be undone

#### Scenario: The size of the picture

- **WHEN** the user drags the right edge of the picture of a layer in the text
- **THEN** that layer keeps the width, also after a reload and in a copy, and a double click on the edge brings back the natural size

#### Scenario: Copying a text into another program

- **WHEN** the user copies a passage with a diagram and pastes it into another program
- **THEN** the name of the diagram is there in its place

### Requirement: Layers

The user SHALL be able to add, name, duplicate, move and delete the layers of a diagram, and to link to each. Every layer SHALL keep its own position and zoom in this browser. The last layer cannot be deleted.

#### Scenario: New layer

- **WHEN** the user clicks "New layer"
- **THEN** an empty layer is shown, and its name can be typed at once

#### Scenario: Going on from a layer

- **WHEN** the user duplicates a layer
- **THEN** the copy can be drawn on without changing the first one
- **AND** a box in both leads to the same note

#### Scenario: Deleting a layer

- **WHEN** the user deletes a layer
- **THEN** another one is shown, and the message offers Undo, which brings it back with what was drawn

### Requirement: Notes of boxes

The user SHALL be able to give a box a note, with a title and a text that can have everything that a text has. The note SHALL belong to the diagram: boxes in several layers can share it, and it is shown beside the drawing without covering it.

#### Scenario: Writing a note

- **WHEN** the user selects a box and chooses "Add note"
- **THEN** a note with the words of the box as its title is open beside the drawing, and can be written at once

#### Scenario: Reading a note

- **WHEN** the user clicks a box with a note while only looking
- **THEN** the note opens, and the drawing stays where it is
- **AND** Escape closes the note again

#### Scenario: Finding a note

- **WHEN** the user opens "Notes of boxes" in the menu of the diagram, or finds words of a note with the search
- **THEN** the note opens beside its diagram, also when no box leads to it any more

#### Scenario: Deleting a note

- **WHEN** the user deletes a note
- **THEN** its boxes stay, and the message offers Undo

#### Scenario: Writing before the drawing is there

- **WHEN** the user clicks into a note, or into the text, while the drawing beside it is still loading
- **THEN** the cursor stays there, and nothing that he types gets lost

### Requirement: Boxes that lead somewhere

Instead of a note, a box SHALL be able to lead to a heading of the same text, or to a concept, wiki or question of the same workspace.

#### Scenario: To a heading of the text

- **WHEN** the user clicks a box that leads to a heading
- **THEN** the text is shown at that heading, and the diagram stays beside it if it was beside the text, or is pinned

#### Scenario: What it leads to is gone

- **WHEN** the user selects a box whose note, heading or concept no longer exists
- **THEN** the app says so, and offers another link or none

### Requirement: Copies of boxes

Within a diagram, a copy of a box SHALL lead to the same note. In another diagram, also of another text or workspace, it SHALL get a copy of the note. Where there are no notes, such as on a board, it SHALL lose the link, and the app says so.

#### Scenario: Into another diagram

- **WHEN** the user copies a box with a note and pastes it into the diagram of another text
- **THEN** its note is there as well, and changing it does not change the first one

#### Scenario: To another layer

- **WHEN** the user chooses "Copy to layer" for selected boxes
- **THEN** that layer opens with a copy of them, which leads to the same notes

### Requirement: Beside the text

On the page for reading, the app SHALL show an open diagram beside the text or the outline, with a divider that can be moved. It SHALL show the diagram of the section that is being read, unless the user has pinned another one. Everywhere else, such as in the side panel, in an answer or in an earlier version, a diagram SHALL open on top of the page.

#### Scenario: Reading on

- **WHEN** a diagram is open and the user scrolls to a section with another diagram
- **THEN** that one is shown beside it

#### Scenario: Keeping a diagram

- **WHEN** the user pins the diagram and reads on
- **THEN** it stays until it is unpinned or closed, or another one is opened

#### Scenario: On top of the page

- **WHEN** the user opens a diagram in the side panel, and then presses Back in the browser
- **THEN** the diagram closes, everything that was drawn is saved, and the panel is still there

### Requirement: Links to a diagram

A diagram, a layer, a note and a box SHALL each have an address that can be copied and opened, in the app and in a new tab.

#### Scenario: A link to a box

- **WHEN** the user opens a link to a box
- **THEN** the text is at its diagram, the layer with the box is open, and the box is in the middle

#### Scenario: What it leads to was deleted

- **WHEN** the diagram, layer or note of the address no longer exists
- **THEN** the text opens as usual

### Requirement: Nothing drawn or written is lost

Layers and notes SHALL be combined one by one when a text was changed in several places at once. Every change from outside of the text, such as renaming or deleting a layer, SHALL be a step that can be undone. A diagram SHALL never get lost by editing the text around it.

#### Scenario: Two tabs without a connection

- **WHEN** one tab adds a layer and another one writes a note in the same diagram, both without a connection, and the connection returns
- **THEN** both have the layer and the note

#### Scenario: Both have written in the same note

- **WHEN** the same note was changed in two places
- **THEN** the words of both are in it

#### Scenario: Drawing in two tabs

- **WHEN** a layer is open for drawing in one tab, and the user wants to draw on it in another one
- **THEN** the second one says that it is open elsewhere, as for every drawing

#### Scenario: Deleting a diagram

- **WHEN** the user deletes a diagram in its menu
- **THEN** the app asks first, and offers Undo afterwards
- **AND** the text from before is an earlier version, in which the diagram can still be looked at

#### Scenario: Deleted elsewhere while it is open

- **WHEN** another tab deletes the diagram that is open
- **THEN** the app says that it is no longer in the text

### Requirement: Diagrams for AIs and programs

An AI or program SHALL see the names, layers and notes of a diagram and what is drawn on each layer. It SHALL be able to change names, titles and texts of notes, and to take out a whole diagram. It SHALL NOT be able to draw, or to add, remove or move diagrams, layers, notes or links of boxes (see `ai-access`).

#### Scenario: Correcting a note

- **WHEN** an AI changes a sentence in a note
- **THEN** the rest of the diagram is as it was, and the change can be taken back with its job

#### Scenario: Taking a job back later

- **WHEN** the user has drawn and written in the diagram since, and undoes the job of the AI
- **THEN** only the words of the AI are gone, and what the user has written in the same note stays

#### Scenario: Adding a layer

- **WHEN** an AI saves a text in which a diagram has another layer
- **THEN** nothing is changed, and the answer says why
