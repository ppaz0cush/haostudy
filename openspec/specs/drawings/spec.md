# Drawings

## Purpose

A knowledge graph, a mindmap or a drawing in Excalidraw lives on the page of a concept, begins as plain text, and can lead to the knowledge wherever that helps.

## Requirements

### Requirement: Three kinds on a page

The app SHALL let the user put knowledge graphs, [mindmaps](../mindmaps/spec.md) and drawings in Excalidraw on every page, and show each as a picture there. A drawing SHALL belong to its page alone: it is copied, deleted, restored, found and saved in backups together with it. Only the user draws, no AI and no program.

#### Scenario: A new one

- **WHEN** the user presses "+ New" and chooses "Knowledge graph", or types "/" and its name on a page
- **THEN** an empty one is on the page and open on the full screen
- **AND** closing it leads to the page

#### Scenario: Change a drawing

- **WHEN** the user clicks on the picture
- **THEN** the canvas opens with everything as it was left, and it has an address
- **AND** "Done", Escape or Back close it, and the keyboard continues where it was

#### Scenario: Wide drawing

- **WHEN** a drawing, or the width that was chosen for it, is wider than the text around it
- **THEN** the picture is as wide as the text, on the page and in the side panel

#### Scenario: Themes

- **WHEN** the theme is changed
- **THEN** the picture follows it, and images in it keep their colors

#### Scenario: Unknown format

- **WHEN** a drawing was made with something this version cannot open
- **THEN** its picture is still shown, and opening it explains the reason without changing it

### Requirement: A node is the same in all three

Everything that can be drawn SHALL begin as words. A node can have a note and point to one concept. ↗ SHALL say that it points to a concept and ● that it has a note, and neither is a color or a border, because those are the user's.

#### Scenario: Pointing to a concept

- **WHEN** the user chooses "Point to a concept" for a node, or presses "@"
- **THEN** a list opens with the words of the node in its field, selected
- **AND** the concept with exactly this name is the first entry and chosen, or making a new one when there is none

#### Scenario: A new concept

- **WHEN** he takes the new one
- **THEN** there is a concept with all lines of these words as the name, the topics of the page, and the note of the node as its first text
- **AND** the node points to it, and one Ctrl+Z takes all of it back

#### Scenario: One that exists

- **WHEN** he takes a concept that exists
- **THEN** the node points to it, keeps its words and its note, and nothing is written on the page of the concept
- **AND** a node without words is called like the concept

#### Scenario: From the note

- **WHEN** he chooses "Point to a concept" while he writes the note of a node
- **THEN** the note is stored before the list opens, and Escape in the list leads back into the note

#### Scenario: Several nodes at once

- **WHEN** several nodes of a knowledge graph are selected and he points them to concepts
- **THEN** each of them points to the concept with its name, or to a new one, and one Ctrl+Z takes all of it back

#### Scenario: Opening it

- **WHEN** the user clicks ↗
- **THEN** the page of the concept opens on the right, and the drawing stays visible
- **AND** a click on the node itself only selects it

#### Scenario: Another name

- **WHEN** the user changes the words of a node that points to a concept
- **THEN** only this node changes, and the concept keeps its name

#### Scenario: The concept is deleted

- **WHEN** a concept is deleted that a node points to
- **THEN** the node stays as text with the last name that it had

### Requirement: Knowledge graphs

A knowledge graph SHALL show nodes, arrows between them, and frames around some of them. A [line](../lines/spec.md) between two concepts is a solid arrow, and appears by itself in every graph that has both. An arrow of which one end is only text is dashed, and exists only in this graph.

#### Scenario: Growing with the keyboard

- **WHEN** the user types, presses Tab and types again
- **THEN** there are two nodes with an arrow between them, and no click was needed

#### Scenario: Both ends become concepts

- **WHEN** both ends of a dashed arrow are concepts
- **THEN** it becomes a line with the same words and note

#### Scenario: Hide here

- **WHEN** the user chooses "Hide here" for a line
- **THEN** it is gone in this graph, and everywhere else it stays

#### Scenario: A frame

- **WHEN** the user moves a frame
- **THEN** what is in it moves along, and nothing that it passes

#### Scenario: A graph inside of a graph

- **WHEN** a node is a concept with a graph on its own page
- **THEN** opening that concept shows the details, and the overview stays as it is

#### Scenario: Once

- **WHEN** the user adds a concept that is on the graph already
- **THEN** it is selected, and nothing is added

### Requirement: Excalidraw

The app SHALL let the user draw boxes, arrows, lines and text freely, and place images. Arrows SHALL only be drawn, never lines between concepts.

#### Scenario: Images take a moment

- **WHEN** an image was just pasted and the user presses "Done"
- **THEN** the canvas closes when the image is part of the drawing

#### Scenario: Copy elements

- **WHEN** elements are copied on one canvas and pasted on another
- **THEN** they are added there, including arrows, images, notes and what they point to, except in the other workspace, which has none of these concepts

### Requirement: Copying drawings

The app SHALL copy a drawing as a whole, and SHALL make every copy independent.

#### Scenario: Duplicate

- **WHEN** the user duplicates a drawing, or copies it and pastes it on any page
- **THEN** changing or deleting one of the two does not affect the other

### Requirement: The picture is never old

After a drawing was changed elsewhere, or an earlier version was brought back, the app SHALL NOT show the picture from before once it knows of the change, and SHALL make the new one by itself.

#### Scenario: Visible in a tab

- **WHEN** a drawing that is visible in a tab is changed elsewhere
- **THEN** within 10 seconds the tab shows that the picture is being made, and then the new one

### Requirement: One tab draws

Only one tab SHALL draw in a drawing at a time. What two computers have drawn without knowing of each other SHALL go together. Where both have changed the same thing, the later change SHALL count, and the other version SHALL stay until the user chooses.

#### Scenario: A second tab

- **WHEN** a drawing is open in one tab and is opened in another one
- **THEN** the second one says so and does not change it

#### Scenario: Two computers, one perhaps without a connection

- **WHEN** one computer adds a node or a shape and the other one moves another one
- **THEN** the drawing has both changes as soon as both are online, and nobody is asked
- **AND** when one has removed a node and the other one has written on an arrow at it, the node is there again with the arrow

#### Scenario: The same node

- **WHEN** both have changed the words or the place of the same node
- **THEN** the later change counts, the drawing and its page say that there is another version, and the user can look at both before he chooses

### Requirement: Drawings stay on the computer

The app SHALL NOT request anything from other servers for drawing.

#### Scenario: The canvas cannot be loaded

- **WHEN** a drawing is opened without a connection, and the canvas was not used since the page was opened
- **THEN** the app says so, and "Try again" opens the drawing once the server can be reached
