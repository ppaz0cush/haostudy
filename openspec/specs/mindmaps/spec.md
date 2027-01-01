# Mindmaps

## Purpose

Quick thoughts branch from one idea in the middle, faster than concepts can be created and arranged. A mindmap takes them down as fast as they are typed, arranges itself, and can lead to the knowledge wherever that helps. It lives on a page, like every [drawing](../drawings/spec.md).

## Requirements

### Requirement: A mindmap on a page

The app SHALL let the user put mindmaps on every page, and begin a concept with one. A mindmap SHALL belong to its page alone, and has the same version history as every drawing.

#### Scenario: With "+ New"

- **WHEN** the user presses "+ New", chooses "Mindmap" and types a name
- **THEN** it opens with the name in the middle, and the next key already works on it

#### Scenario: New in a text

- **WHEN** the user chooses "Mindmap" after typing "/"
- **THEN** an empty mindmap covers the app, and what he types is in the middle
- **AND** after "Done" or Escape its picture is in the text, and a click on that opens it again

#### Scenario: Something it shows has changed

- **WHEN** a concept on it gets another title, or gets a line to another one on it
- **THEN** the mindmap and its picture in the text show that, without being changed themselves

### Requirement: Growing with the keyboard

With a branch selected, Tab SHALL add one below it and Enter one beside it, whose words can be typed at once. A letter or F2 SHALL change its words, Space fold it, Delete remove it with everything below it, and the arrow keys go to the nearest branch. Every letter SHALL be saved, also when the page is closed in the middle of a word.

#### Scenario: Fast typing

- **WHEN** the user types words, Enter, Enter, more words, Tab and more words without a pause
- **THEN** every word is on the branch that it was meant for, and no key does anything else in the app

#### Scenario: Nothing written

- **WHEN** the user leaves a new branch without words, with Enter, Escape or a click elsewhere
- **THEN** it is gone, and undo does not know it

#### Scenario: A list from somewhere else

- **WHEN** the user pastes several lines, with bullets or further to the right
- **THEN** each becomes a branch, below the one that it belonged to in the list
- **AND** a branch that was copied can be pasted into another mindmap with its links, and into other programs as a list. From Tech to Life and back, only its words and notes come along

### Requirement: Arranged by itself, or by hand

A mindmap SHALL arrange itself until the user drops a branch on an empty place. From then on, everything SHALL stay where it is, and something new SHALL come where there is room. "Sort" SHALL arrange everything again, in the order and on the sides that it has at the moment.

#### Scenario: A place of its own

- **WHEN** the user drags a branch to an empty place
- **THEN** it moves there with everything below it, and nothing else moves

#### Scenario: Onto another branch

- **WHEN** the user drops a branch on another one
- **THEN** it is below that one, with everything that was below it

#### Scenario: Without a branch

- **WHEN** the user double-clicks an empty place, or chooses "Take off its branch"
- **THEN** the words stand on their own, and can be dropped on a branch later

#### Scenario: Sorting by mistake

- **WHEN** the user presses "Sort", and then Ctrl+Z
- **THEN** everything is back where he had put it

### Requirement: Colors

Every branch SHALL have a color, also the one in the middle, and the line that leads to it has the same. A new branch SHALL look like the one before it, wherever it is made. The first one is blue. A main branch has a box, and one further down is text until the user chooses its color: then it has a box, too.

#### Scenario: The next one

- **WHEN** the user presses Tab or Enter on a branch, or pastes a list there
- **THEN** what is new has the color of that branch, and a box if that branch is further down and has one

#### Scenario: On an empty place

- **WHEN** the user double-clicks an empty place
- **THEN** the new one has the color of the branch that he made or selected last in this mindmap, or else of the one in the middle

#### Scenario: Another color

- **WHEN** the user chooses a color for a branch with a right click or in its bar
- **THEN** only this branch changes, and nothing that is below it
- **AND** "Color everything below too" gives its color to all of that in one step

#### Scenario: Moving it

- **WHEN** the user drops a branch on another one, takes it off its branch, or copies it into another mindmap
- **THEN** it keeps its color, and a main branch its box

#### Scenario: A mindmap from before

- **WHEN** the user opens a mindmap in which only the main branches have a color of their own
- **THEN** it looks as before, and opening it changes nothing
- **AND** the rules above count for what he adds, colors or moves there

### Requirement: Branches that lead to the knowledge

A branch is a node like those of every [drawing](../drawings/spec.md): it can have a note and lead to a concept. It SHALL be called what that is called now, unless the user has written words of his own, which nobody changes.

#### Scenario: Finding it

- **WHEN** the user presses "@" on a branch, or in a new one
- **THEN** he can take the concept with these words, find another one, or make a new one
- **AND** going away without a choice changes nothing

#### Scenario: Opening it

- **WHEN** the user clicks ↗ on a branch
- **THEN** the concept opens beside the mindmap

#### Scenario: Already there

- **WHEN** the user chooses a concept that is on the mindmap already
- **THEN** that branch is selected, and nothing is added

#### Scenario: Looking from the other side

- **WHEN** a concept is on a mindmap
- **THEN** its page names the page with the mindmap
- **AND** it counts as used when another page is deleted with its concepts

#### Scenario: Its target was deleted

- **WHEN** what a branch leads to does not exist any more
- **THEN** the branch stays with the last title that it had

### Requirement: Branches and lines

A branch means "inside" and SHALL NOT be a [line](../lines/spec.md). Creating, moving and removing branches SHALL never create, change or delete one. Lines between concepts on a mindmap SHALL be shown by themselves, and can be hidden on it.

#### Scenario: A connected concept below another one

- **WHEN** a concept is below one that it has a line to
- **THEN** the kind of line stands on the branch

#### Scenario: Connecting

- **WHEN** the user chooses "Connect" and clicks another branch, and both lead to concepts
- **THEN** they are connected everywhere, and the user chooses the kind

#### Scenario: Only drawn

- **WHEN** one of the two is no concept
- **THEN** a stroke is drawn between them that exists only on this mindmap, and can have words

#### Scenario: Adding what belongs to it

- **WHEN** the user chooses "Related…" for a concept
- **THEN** he sees which concepts are connected with it that are not on the mindmap, and each that he chooses becomes a branch

### Requirement: Undo on a mindmap

Undo SHALL take back what was done last, whether that was on the mindmap or a line or concept that was created from it, and nothing from before it was opened.

#### Scenario: Two kinds of steps

- **WHEN** the user moves a branch, connects two concepts, and presses Ctrl+Z twice
- **THEN** the line goes first, and then the branch is back

#### Scenario: Changed on another computer

- **WHEN** another computer has changed the mindmap since
- **THEN** undo does not bring back what was there before that

### Requirement: Looking and several places

A mindmap SHALL be ready for writing when it opens, as long as no other tab has it. Opening it, looking at it and leaving it SHALL change nothing. Another tab SHALL show it with every change, and can fold branches for itself.

#### Scenario: A second tab

- **WHEN** a mindmap is open in one tab and is opened in another one
- **THEN** the second one shows it for looking, and a click on a branch opens what it leads to

#### Scenario: Two computers without a connection

- **WHEN** both have changed the same mindmap
- **THEN** both changes are on it, unless they are about the same branch: then both versions stay until the user chooses one

### Requirement: What others see

Backups, programs and AIs SHALL be able to read a mindmap completely, also what is folded away. An AI SHALL NOT change one.

#### Scenario: An AI reads it

- **WHEN** an AI reads a page with a mindmap
- **THEN** it gets the branches as a list with what each leads to, and the lines between them
