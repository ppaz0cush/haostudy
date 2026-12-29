# Boards

## Purpose

Boards show concepts and their connections in an arrangement made by hand. A concept can be on many boards; each board has its own positions and appearance.

## Requirements

### Requirement: Adding concepts quickly

The app SHALL place a concept on a board through a double-click, a name and Enter, suggesting existing concepts while typing.

#### Scenario: New concept

- **WHEN** the user double-clicks empty space, types a new name and presses Enter
- **THEN** the concept is created in the board's topic and placed there

#### Scenario: Several in a row

- **WHEN** the user adds concepts with the keyboard or the button, without pointing at a place
- **THEN** each goes to the free place that is nearest to the middle of the view, and covers nothing

#### Scenario: Concept already on the board

- **WHEN** the chosen concept is on the board already
- **THEN** it is selected and not placed twice

#### Scenario: A name with several lines

- **WHEN** the name of a concept has line breaks
- **THEN** it is drawn as high as they need, up to five lines, on every board, and as before when they are removed
- **AND** the size that was chosen for it on a board stays the same

### Requirement: Arranging

The app SHALL let the user move, resize, recolor and reshape nodes, select several of them, and arrange all or the selected ones automatically. Every change SHALL be saved without further action.

#### Scenario: Independent boards

- **WHEN** a concept is moved on one board
- **THEN** its position on other boards stays the same

#### Scenario: View per board

- **WHEN** the user leaves a board and returns
- **THEN** zoom and position are restored

#### Scenario: Opening a board

- **WHEN** a board appears
- **THEN** everything is in its place at once, so that an early click meets what is under the pointer

### Requirement: Frames

The app SHALL let the user group concepts of a board in frames: titled areas with a background color behind the concepts, which can be moved and resized. A concept SHALL be in at most one frame of a board, and that SHALL be a part of the board and say nothing about the concept elsewhere. Frames SHALL not contain each other.

#### Scenario: Around a selection

- **WHEN** the user selects concepts and presses Shift+F, or chooses it in their menu
- **THEN** a frame appears around them, and its title can be typed at once

#### Scenario: Moving it

- **WHEN** the user moves a frame by its title or border, or with the arrow keys
- **THEN** everything in it moves along, in one step that can be undone
- **AND** concepts that it only passes over do not become a part of it

#### Scenario: In and out

- **WHEN** the user drops a concept so that its middle is in a frame, or adds one there
- **THEN** it belongs to that frame, and to the smallest one if there are several
- **AND** it leaves the frame when it is dragged out or taken out with its menu

#### Scenario: Another size

- **WHEN** the user resizes a frame
- **THEN** no concept moves, and whatever is inside then belongs to it, unless it is in another frame

#### Scenario: Working inside

- **WHEN** the user double-clicks, drags, or begins a selection inside a frame
- **THEN** that works as on the empty canvas, and the frame is only selected when all of it is within the selection

#### Scenario: Removing a frame

- **WHEN** the user removes a frame
- **THEN** its concepts stay on the board where they are
- **AND** the frame is in the trash, from where it returns with what is inside

#### Scenario: Arranging a board with frames

- **WHEN** the user arranges the whole board
- **THEN** the concepts in each frame are arranged in it, and the frames and all other concepts around each other, so that nobody changes his frame

#### Scenario: Two computers

- **WHEN** a frame is moved on one computer while a concept in it is moved on another one
- **THEN** both are where they were put, and the concept is only in the frame if it is seen there

### Requirement: Connecting

The app SHALL connect concepts by dragging from one to another, and SHALL offer the kind of connection right after.

#### Scenario: Drop on empty space

- **WHEN** a connection is dropped on empty space
- **THEN** the app asks for a concept, creates or places it there, and connects it

#### Scenario: Connect again in another way

- **WHEN** the two concepts are connected with the usual kind already
- **THEN** the kinds that connect them are marked, and choosing another one adds a second connection
- **AND** closing the menu adds nothing

#### Scenario: Connected in that way already

- **WHEN** the user draws or changes a connection so that it says the same as another one
- **THEN** only the other one remains, and it is shown on this board even if it was hidden there

#### Scenario: Undo after connecting them again

- **WHEN** a connection was deleted on one board, the same one is drawn on another, and the user presses Ctrl+Z on the first
- **THEN** the two concepts are still connected once

#### Scenario: Hide on one board

- **WHEN** the user hides a connection on a board
- **THEN** it remains part of the knowledge and visible elsewhere
- **AND** drawing it again on that board shows it again

### Requirement: Removing is not deleting

The app SHALL distinguish removing a concept from a board from deleting it everywhere.

#### Scenario: Remove

- **WHEN** the user removes a concept from a board
- **THEN** its knowledge, document, connections and other boards are untouched

### Requirement: Details beside the board

The app SHALL open a concept of a board in the side panel and keep the concept in sight.

#### Scenario: Concept at the edge

- **WHEN** the panel would cover the concept that was opened
- **THEN** the board moves as far as needed to show it, and no further

### Requirement: Temporary views

The app SHALL highlight, hide and expand connections without changing the stored board.

#### Scenario: Highlight

- **WHEN** the user highlights the connections of a concept
- **THEN** concepts within the chosen number of steps stand out, and the rest is dimmed or hidden

#### Scenario: Expand

- **WHEN** the user expands a concept
- **THEN** connected concepts that are not on the board appear as suggestions, which can be kept or dismissed
- **AND** they cover neither each other nor what is on the board

#### Scenario: Arrange while others are hidden

- **WHEN** the user hides the other concepts and arranges or selects all
- **THEN** that applies only to the concepts that are shown

#### Scenario: Back to board

- **WHEN** the user leaves the temporary view
- **THEN** the board looks exactly as before

### Requirement: Describing a board

The app SHALL let the user write, change and empty the description of a board from its menu, on the board and in the list of boards. The list SHALL show it.

#### Scenario: Leaving the description

- **WHEN** the user changes the description and presses Enter or clicks elsewhere
- **THEN** it is saved, and can be undone

#### Scenario: Escape in the description

- **WHEN** the user presses Escape while editing the description
- **THEN** it stays as it was before

### Requirement: Priority of a board

The app SHALL let the user give a board the priority High, Medium or Low, as for concepts and questions: in the list, for one board or for all that are selected, with P or from the menu, and in the header of an open board. A new board SHALL begin with Low unless the user has chosen another default.

#### Scenario: Boards from before

- **WHEN** the user opens or restores boards from before there was a priority
- **THEN** all of them have Low, and nothing else about them is different, including when they were modified

#### Scenario: Most important first

- **WHEN** the user sorts or groups the list by priority
- **THEN** the order is High, Medium, Low, not that of the alphabet

#### Scenario: On an open board

- **WHEN** the user clicks the priority in the header and chooses another one
- **THEN** it is saved, and Ctrl+Z on that board takes it back

#### Scenario: Copy

- **WHEN** the user duplicates a board
- **THEN** the copy has the same priority

### Requirement: List of boards

The app SHALL list all boards in a table with the same features as that of the concepts: filtered by words, by topic, by priority, by the concepts on them and with the advanced filter, sorted, grouped by topic or priority, and with views that are saved for boards alone.

#### Scenario: Boards that show something

- **WHEN** the user filters by knowledge and chooses a concept
- **THEN** the list has the boards on which that concept is, and with "Does not contain" all others

#### Scenario: New board in a filtered list

- **WHEN** the user creates a board while the filter asks every board for a topic
- **THEN** the new board gets that topic

#### Scenario: Several boards

- **WHEN** the user selects several boards
- **THEN** topics are added to all of them, all get the same priority, or all are deleted, in one step that can be undone as one
- **AND** the menu of a board is about that board alone, also while others are selected

### Requirement: Undo per board

The app SHALL undo and redo everything done on a board, including renaming and connecting, and everything done outside of boards, such as deleting a concept or editing it in the panel. It SHALL take the newest step first and SHALL leave steps of other boards alone. The buttons in the header SHALL name and do the same as the keys.

#### Scenario: Undo a move

- **WHEN** the user moves a concept and presses Ctrl+Z
- **THEN** it returns to its previous position

#### Scenario: One action, one step

- **WHEN** the user connects a concept to a new one, or moves a suggestion together with concepts of the board, and presses Ctrl+Z once
- **THEN** all of it is undone, including the new concept

#### Scenario: Undo a deletion

- **WHEN** the user moves a concept, deletes another one everywhere, and presses Ctrl+Z
- **THEN** the deleted concept is back, and the moved one stays where it is until Ctrl+Z is pressed again

#### Scenario: Redo ends with something new

- **WHEN** the user undoes a step on a board and then does something new, on the board or outside of boards
- **THEN** the undone step cannot be redone any more

#### Scenario: The beginning of a board

- **WHEN** the user creates a board and undoes everything done on it
- **THEN** the open board stays, and nothing older is undone from there

#### Scenario: Undo in the list of boards

- **WHEN** the user renames a board, chooses its topics or priority, or describes it in the list of boards, and presses Ctrl+Z there
- **THEN** that change is taken back, and nothing older

### Requirement: Keys on a board

The app SHALL apply the keys of a board wherever the focus is, except in the side panel, whose content they could be meant for, and where the user is typing or choosing something. Enter, Space and Tab stay with a focused button or link, and Tab leads out of the edge of the sidebar and into messages. Undo, redo and finding a concept on the board work from the side panel, too.

#### Scenario: Board opened from the list

- **WHEN** the user opens a board from the list of boards and presses N
- **THEN** a concept can be added at once, without a click on the board

#### Scenario: Focus in the panel

- **WHEN** a concept is selected on the board and the user presses Delete on a button in the side panel
- **THEN** the concept stays on the board

#### Scenario: Something deleted in the panel

- **WHEN** a concept is selected on the board, and the user deletes a connection in the side panel and presses Delete once more
- **THEN** the concept stays on the board

#### Scenario: Escape in the panel

- **WHEN** a concept is selected on the board and the user presses Escape while the focus is in the side panel
- **THEN** the panel closes and the concept stays selected

#### Scenario: Back to the board

- **WHEN** the user then clicks a concept on the board and presses Delete
- **THEN** that concept is removed from the board

#### Scenario: Holding Delete

- **WHEN** the user removes concepts from the board and keeps holding the key
- **THEN** nothing else is removed, and no connection is deleted

#### Scenario: Connection that is not shown any more

- **WHEN** a connection was selected, then hidden or left without its concepts, and the user presses Delete
- **THEN** the connection is kept
