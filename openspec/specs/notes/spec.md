# Notes

## Purpose

A note is a small text on something on a page or in a drawing. It is there when the user wants to know more about a word or a node, and never in the way.

## Requirements

### Requirement: Where a note can be

The app SHALL let the user put a note on words of a page, also on a part of a word, on a whole block, on a node, a drawn arrow, and a line. Each note SHALL belong to exactly one place. A concept itself SHALL have none, because it has a page.

#### Scenario: On words

- **WHEN** the user selects words and presses Ctrl+Alt+M, or the button in the toolbar
- **THEN** he can write a note, and the words have a dotted underline from then on

#### Scenario: On a block

- **WHEN** a block has a note, such as a picture, code or a drawing
- **THEN** ● is at its side

#### Scenario: Words that have one already

- **WHEN** the user selects words of which some have a note
- **THEN** that note opens, and nothing is overwritten

#### Scenario: On a line

- **WHEN** a line between two concepts has a note
- **THEN** every graph that shows the line has it

### Requirement: Seeing it

A note SHALL appear when the mouse or the keyboard is on its place, stay open while the mouse is in it, and go away otherwise. Hover SHALL show notes and nothing else: neither links nor concepts show anything.

#### Scenario: From one to the next

- **WHEN** the mouse moves from a word with a note to another one
- **THEN** the other note is there at once

#### Scenario: Only reading

- **WHEN** a page or a drawing can only be read, such as an earlier version
- **THEN** its notes can be seen and not changed

### Requirement: Writing it

A click into a note SHALL make it writable in its place. It SHALL have several lines, bullets, numbers, bold, italic, code and links, and nothing else. What is typed SHALL be saved like everything else.

#### Scenario: Leaving

- **WHEN** the user clicks elsewhere or presses Escape
- **THEN** the note is stored, and an empty one is gone

#### Scenario: Deleting

- **WHEN** the user deletes a note
- **THEN** the words, the block or the node stay, and Ctrl+Z brings it back

### Requirement: Notes go along

Copying, moving, undo, the trash, earlier versions, backups and "Point to a concept" SHALL take notes along.

#### Scenario: Copying a paragraph

- **WHEN** the user copies words with a note into another page
- **THEN** the note is there as well, and changing one does not change the other

### Requirement: Found by the search

The search SHALL find the words of notes and lead to their place. No list SHALL show notes on their own.

#### Scenario: Words in a note

- **WHEN** the words are only in the note of a node
- **THEN** the result says that it is a note, and opens the drawing at this node
