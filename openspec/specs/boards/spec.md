# Boards

## Purpose

Boards show concepts and their connections in an arrangement made by hand, or are free drawings whose shapes can lead to concepts and questions, or mindmaps (see `mindmaps`). A concept can be on many boards; each board has its own positions and appearance.

What is said about concepts on a board, connections, arranging and temporary views is about graphs.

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

### Requirement: Copying to another board

The app SHALL copy concepts from one board to another with the keys of the clipboard, also between tabs, and from the menu to a board that exists or a new one. They are the same concepts: only their places, sizes, shapes and colors are new, and belong to the other board from then on.

#### Scenario: Copy and paste

- **WHEN** the user copies several concepts with Ctrl+C and presses Ctrl+V on another board
- **THEN** they stand there in the same arrangement, around the pointer, or in the middle of the view when it is somewhere else
- **AND** the connections between them are drawn, except those that were hidden on the first board

#### Scenario: Something is there

- **WHEN** they would cover something
- **THEN** all of them move together to the nearest free place

#### Scenario: Already on the board

- **WHEN** some of them are on the board already
- **THEN** these stay as they are, everything that was pasted is selected, and the app says so

#### Scenario: Undo pasting

- **WHEN** the user presses Ctrl+Z after pasting
- **THEN** all of them are gone from this board in one step, and the first board and the concepts are untouched

#### Scenario: Fields and the side panel

- **WHEN** the user copies or pastes in a field or in the side panel
- **THEN** that is about the text there. Pasting copied concepts into a text gives their titles

### Requirement: Removing is not deleting

The app SHALL distinguish removing a concept from a board from deleting it everywhere.

#### Scenario: Remove

- **WHEN** the user removes a concept from a board
- **THEN** its knowledge, document, connections and other boards are untouched

### Requirement: Deleting boards with their concepts

On request, the app SHALL delete boards together with the concepts that nothing else needs, after showing which these are, and in one step that Undo and the trash bring back completely. "Delete board" SHALL stay what it was: at once, and without the concepts.

#### Scenario: What needs a concept

- **WHEN** a concept is on another board, in a question, a fundamental of a topic, linked in a text that stays or in a drawing there, or connected with a concept that is not on these boards
- **THEN** it stays, also when that other thing is archived, but not when it is in the trash
- **AND** two concepts of these boards that are connected do not keep each other

#### Scenario: Look first

- **WHEN** the user chooses "Delete board and its concepts…" in the menu of a board
- **THEN** he sees the concepts that would go, all of them ticked, and those that stay, each with what needs it
- **AND** the button says what it does, for example "Delete board and 12 concepts", and Escape changes nothing

#### Scenario: Keep one of them

- **WHEN** the user removes the tick of a concept
- **THEN** only this one stays as well, and the app says how many connections with what goes are lost, and that links to it lead nowhere

#### Scenario: Nothing would go

- **WHEN** something else needs every concept of the board
- **THEN** the app says so, and the board can still be deleted

#### Scenario: A text that stays

- **WHEN** a concept stays, and its text links to another concept that is only on this board
- **THEN** that one stays, too, and so does what its text links to

#### Scenario: Several boards at once

- **WHEN** the user selects two boards and deletes them with their concepts
- **THEN** a concept that is only on these two goes

#### Scenario: A drawing

- **WHEN** the board is a drawing
- **THEN** the concepts that its shapes lead to count as those on the board, and a question that a shape leads to stays

#### Scenario: Used in the meantime

- **WHEN** another computer uses one of the concepts in a question while the list is open, and the user confirms
- **THEN** this concept stays, everything else goes, and the message says so

#### Scenario: Not everything can be seen

- **WHEN** there is no connection, something could not be saved, or a drawing cannot be read
- **THEN** nothing is deleted, and the app says why

### Requirement: Details beside the board

The app SHALL open a concept of a board in the side panel and keep the concept in sight.

#### Scenario: Concept at the edge

- **WHEN** the panel would cover the concept that was opened
- **THEN** the board moves as far as needed to show it, and no further

#### Scenario: A small window

- **WHEN** a board with a long name and many topics is open in a window of 1,000 pixels, with or without details beside it
- **THEN** the name is complete, and every button of the board can be reached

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

### Requirement: Three types of boards

The app SHALL ask for the type of a new board, a graph, a mindmap or a drawing, and SHALL show it in the list. The type SHALL NOT change later. A graph SHALL be what is chosen at first.

#### Scenario: A new drawing

- **WHEN** the user creates a board as a drawing
- **THEN** an empty canvas opens as a part of the page, ready to draw, without a tool for drawing by hand

#### Scenario: Only for graphs

- **WHEN** the user adds or copies a concept to a board from somewhere else
- **THEN** only graphs are offered

#### Scenario: Duplicate, delete and restore

- **WHEN** the user duplicates, deletes or restores a board that is a drawing
- **THEN** what is drawn is copied, deleted or restored with it, and the copy is independent
- **AND** the concepts and questions that it leads to are untouched

#### Scenario: Undo a new drawing

- **WHEN** something was drawn on a new board, and the user undoes in the list of boards that it was created
- **THEN** the board stays

### Requirement: Looking and drawing

A drawing SHALL open for looking, and an empty one for drawing. While looking, nothing SHALL be changed by accident, and several tabs SHALL be able to show it. While drawing, everything SHALL work as in Excalidraw and be saved by itself.

#### Scenario: Begin at once

- **WHEN** the user chooses "Edit" for a drawing that he sees, with or without a connection
- **THEN** he can draw at once, without waiting for the server
- **AND** what is newer on the server appears a moment later, like every change from elsewhere

#### Scenario: Two tabs

- **WHEN** a drawing is being edited in one tab, and the user chooses "Edit" in another
- **THEN** the other tab says so and goes on showing the drawing, with every change

#### Scenario: Changed elsewhere

- **WHEN** a drawing is changed on another computer while it is open
- **THEN** the change appears, and zoom and position stay
- **AND** when it was changed here at the same time, both versions are kept, and the user can choose

#### Scenario: Leaving with a new image

- **WHEN** an image was just pasted and the user leaves the page
- **THEN** the image is part of the drawing

#### Scenario: Nearly full

- **WHEN** a drawing is nearly as large as one can be
- **THEN** the app says so while the user can still go on elsewhere

### Requirement: Shapes that lead somewhere

The app SHALL let the user link any shape to one concept or question, or to none. While looking, a click on such a shape SHALL open what it leads to in the side panel. While drawing, a click SHALL select it, as every shape.

#### Scenario: Create a concept

- **WHEN** the user selects a shape with words and presses "Create concept"
- **THEN** a concept with these words as its title and the topic of the board exists, the shape leads to it, and the user can write its text in the panel at once

#### Scenario: The concept exists

- **WHEN** there is a concept with the words of the shape as its name
- **THEN** the app offers that one instead of creating another

#### Scenario: Link

- **WHEN** the user presses "Link to…" or Ctrl+K while shapes are selected and chooses a concept or question
- **THEN** all of them lead to it, and Ctrl+Z takes that back

#### Scenario: Several one after the other

- **WHEN** the panel is open and the user clicks another linked shape
- **THEN** the panel shows what that one leads to, and the shape stays in sight

#### Scenario: No link

- **WHEN** the user clicks a shape without a link while looking, or moves the canvas
- **THEN** nothing opens

#### Scenario: Shape in a frame

- **WHEN** a shape and the frame around it both have a link
- **THEN** a click on the shape opens that of the shape

#### Scenario: What it leads to is gone

- **WHEN** the concept or question was deleted
- **THEN** the shape stays, the app says that it no longer exists, and restoring it repairs the link

#### Scenario: Found from the other side

- **WHEN** a shape leads to a concept or question
- **THEN** "Mentioned in" there names the board, and opens it with the shape in sight
- **AND** Ctrl+K finds the board by the words in it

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

The app SHALL list all boards in a table with the same features as that of the concepts: filtered by words, by topic, by priority, by the concepts on them, by the days on which they were changed or created (see `knowledge`) and with the advanced filter, sorted, grouped by topic or priority, shown as a table or as cards in columns, and with views that are saved for boards alone.

#### Scenario: Boards that show something

- **WHEN** the user filters by knowledge and chooses a concept
- **THEN** the list has the boards on which that concept is, and with "Does not contain" all others

#### Scenario: New board in a filtered list

- **WHEN** the user creates a board while the filter asks every board for a topic
- **THEN** the new board gets that topic

#### Scenario: Several boards

- **WHEN** the user selects several boards
- **THEN** topics are added to all of them, all get the same priority, or all are deleted, with or without their concepts, in one step that can be undone as one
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
