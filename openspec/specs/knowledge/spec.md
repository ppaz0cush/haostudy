# Knowledge

## Purpose

Concepts are the units of technical knowledge. They exist once in the workspace and are shared by topics, boards and questions. This capability covers creating, finding, editing and connecting them.

## Requirements

### Requirement: Quick creation without duplicates

The app SHALL create a concept from nothing but a name, from any page, and SHALL suggest existing concepts while the name is typed.

#### Scenario: New name

- **WHEN** the user presses C, types a name that does not exist and presses Enter
- **THEN** the concept is created and opened in the side panel
- **AND** what is typed next goes into its document
- **AND** it begins with the status New and the priority Low, unless the user has chosen other defaults

#### Scenario: Existing name

- **WHEN** the typed name equals the title of an existing concept, ignoring case
- **THEN** that concept is preselected and Enter opens it instead of creating a second one
- **AND** creating another concept with the same name remains possible as an explicit choice

#### Scenario: From a template

- **WHEN** the user chooses "New concept from …" in Ctrl+K and types a title
- **THEN** the concept begins with the text and the topics of that template (see `templates`)

### Requirement: Knowledge table

The app SHALL list all concepts in a table that can be filtered by text, topic, status, priority, document, missing connections, archived state and the days on which they were changed or created, sorted by several columns, grouped, and adjusted in its columns.

#### Scenario: Combined filters

- **WHEN** several filters are active
- **THEN** a concept is shown if it matches any chosen value of each property
- **AND** the filter for topics can also find concepts that do not have any of the chosen ones, have none at all, or have some (see `questions`)
- **AND** the advanced filter joins conditions with "and" and "or", as for questions

#### Scenario: What was changed lately

- **WHEN** the user chooses "Last 7 days" for "Modified", in any table
- **THEN** it has what was changed today and in the six days before, as days begin and end where the user is
- **AND** a view that is saved with it means the last seven days whenever it is opened

#### Scenario: From one day to another

- **WHEN** the user chooses two days for "Created" or "Modified", or only one of both
- **THEN** both days are included, and the side without a day has no limit
- **AND** nothing is shown when the first day is after the last one

#### Scenario: Views from before there were days

- **WHEN** the app opens or restores such a view
- **THEN** it shows the same as before, whatever day it is from

#### Scenario: Return to the table

- **WHEN** the user opens a concept and comes back, or restarts the app
- **THEN** filters, sorting and columns are as they were left
- **AND** the scroll position is kept while the app stays open

#### Scenario: Width of a column

- **WHEN** the user drags the right border of a column, in any table
- **THEN** the border stays below the pointer, and the columns in front of it do not move
- **AND** the column keeps this width until it is reset, while a column without a chosen width can fill what is left over
- **AND** a click on the border changes nothing

#### Scenario: Opening a row

- **WHEN** the user opens a row in the side panel
- **THEN** the row stays under the pointer, although the table gets narrower

#### Scenario: Keyboard from anywhere

- **WHEN** the user presses the down key in the filter text, or while nothing in the table has the focus
- **THEN** the first match or the next row becomes active
- **AND** the active row is always completely visible

### Requirement: Saved views

The app SHALL keep any number of named views per table, each with its filters and layout. Their tabs stay in one line without scrolling, and those that do not fit are in a list where they are found by name.

#### Scenario: Save and return

- **WHEN** the user saves the current filters and layout under a name
- **THEN** a tab restores them later, and unsaved deviations from the view are marked

#### Scenario: The first view

- **WHEN** a page is new, or nobody has changed its first view
- **THEN** there is a view "All" that shows everything on it
- **AND** it can be renamed, changed, moved and deleted like any other, only not when it is the last one

#### Scenario: Seeing everything

- **WHEN** a view hides something, and the user chooses "Clear filters"
- **THEN** everything is shown, and the view stays as it was saved until the user updates it

#### Scenario: Deleting the current view

- **WHEN** the user deletes the view that is shown
- **THEN** the one before it is shown, and Undo or the trash bring the deleted one back

#### Scenario: More views than fit

- **WHEN** the tabs do not fit into the line
- **THEN** a button says how many are left out and lists all views, and the current one always has a tab

#### Scenario: Order

- **WHEN** the user drags a tab, or moves a view to the front
- **THEN** the order is kept, and it decides which views have a tab

#### Scenario: Trying out filters

- **WHEN** the user changes the filters of a view
- **THEN** no tab moves, and a click on the current tab does not discard the changes

### Requirement: Status

The app SHALL show how far a concept is as New, Editing, Learning or Solid. The user sets it by hand, and a new concept is New unless the user has chosen another default.

#### Scenario: Data from before these names

- **WHEN** the app opens or restores data with the earlier names
- **THEN** "Not started" has become New and "Needs review" Editing, in concepts and in the filters of views

### Requirement: Defaults for new records

The app SHALL let the user choose what new concepts, questions and boards begin with, in the menu of the column header: status, priority and topics of concepts, these and the confidence of questions, and the priority and topics of boards. Only this browser remembers it. What exists already, saved views, copies, and what AIs and programs create stay as they are.

#### Scenario: Choosing a default

- **WHEN** the user right-clicks the header of a column and chooses a value under "Default for new concepts"
- **THEN** every concept that is created in the app from then on has it, also in other tabs and after a reload

#### Scenario: Topics from the place

- **WHEN** a page, a filter, a board or a linked concept already gives the new record topics
- **THEN** it gets those, and not the default ones

#### Scenario: Nothing as default

- **WHEN** the user removes all default topics, or chooses "Not rated" as confidence
- **THEN** new records have none, while status and priority always have a value

### Requirement: Editing in place

The app SHALL let the user edit the title and the description where they are shown, and status, priority and topics directly in the table, for one row or for all selected rows.

#### Scenario: Leaving while typing

- **WHEN** the user types a title or a description and leaves without pressing Enter, for example by reloading, going back or opening another concept
- **THEN** the text is saved in the concept it was typed for, as one step that can be undone

#### Scenario: Several lines

- **WHEN** the user presses Shift+Enter in a title, a description, a name or a label, or pastes text with line breaks
- **THEN** the lines are kept as they are, and Enter still saves
- **AND** the field grows with them up to five lines and scrolls then, and a row in a table shows the first five

#### Scenario: Changing one's mind

- **WHEN** the user presses Escape while typing, or leaves a title empty
- **THEN** the previous text is shown again, and nothing is saved

#### Scenario: Looking something up in between

- **WHEN** the user goes to another window or tab in the middle of a name, and comes back
- **THEN** what was typed is saved, and the user types on in the same field, wherever its row is by now
- **AND** Escape brings back the text from before, unless that was changed elsewhere in the meantime

#### Scenario: Several rows

- **WHEN** the user selects rows and sets a property
- **THEN** all of them change in one step that can be undone as one

#### Scenario: Menu of a selected row

- **WHEN** the user opens the menu of a row that belongs to the selection
- **THEN** the menu acts on all selected rows, as the bar for the selection does, including those in collapsed groups

#### Scenario: Clear the selection

- **WHEN** the user presses Escape while rows are selected, also right after ticking them with the mouse
- **THEN** no row is selected any more

#### Scenario: An edit that moves a row out of the filter

- **WHEN** a row disappears because it no longer matches the filter, and the user presses an arrow key
- **THEN** the table goes on at the place where the row was, and until then no other row is active

#### Scenario: Rename a row that is listed more than once

- **WHEN** the table is grouped by topic and the user renames a concept with the menu or F2
- **THEN** the field opens at the place that was chosen, and the new name appears at all of them
- **AND** after Enter the keys of the table go on working for that row

### Requirement: Cards in columns

The app SHALL show the list of concepts, of questions and of boards, on every page and in every workspace that has it, either as a table or as cards in columns, one column for each value of what the list is grouped by. Without a grouping, that SHALL be the status, and for boards the priority. Which of the two is shown SHALL be a part of the view.

#### Scenario: Switch

- **WHEN** the user chooses the cards beside the button "View"
- **THEN** the same rows, with the same filters, order and visible properties, are cards, and what has no value is left out on them
- **AND** a view that was saved this way is shown this way again, while all earlier views stay tables

#### Scenario: Drag a card

- **WHEN** the user drags a card to another column
- **THEN** it gets the value of that column, in one step that can be undone
- **AND** when the columns are topics or pages, it only leaves the one from which it was dragged, and keeps the others

#### Scenario: Drag a selected card

- **WHEN** the dragged card belongs to the selection
- **THEN** the other selected cards move as well, but with topics and pages only those of the same column

#### Scenario: The card is not where it was dropped

- **WHEN** a card disappears because of a filter or the page, or is dropped on "No topic" while it has other topics
- **THEN** a message says so and offers Undo

#### Scenario: Columns without cards

- **WHEN** no card has a value
- **THEN** its column is there nevertheless, and those of topics and pages are narrow and come last

#### Scenario: Keyboard

- **WHEN** the user presses the arrow keys
- **THEN** they go through the cards of a column and to the next column that has any, and all keys of the table work for the active card
- **AND** a card that changes its column stays the active one

### Requirement: Topics

The app SHALL let the user create a topic by typing its name wherever topics are chosen for an item, and rename, recolor and delete topics wherever they are listed: in that list, in the filter, on the topic's page and in the settings.

#### Scenario: Rename in a table

- **WHEN** the user opens the topics of a row and changes the name or the color of one of them
- **THEN** it changes everywhere, and the list stays open

#### Scenario: Delete a topic

- **WHEN** the user deletes a topic
- **THEN** everything filed under it is kept, a filter in which it was deleted no longer contains it, and the message offers Undo

### Requirement: Side panel and full page

The app SHALL show a concept in a side panel without leaving the current page, and as a full page with its own address, which is the page for reading (see `documents`). In the [Wiki](../wiki/spec.md), it SHALL always open the full page.

#### Scenario: Stepping through a list

- **WHEN** a concept was opened from a table and the user presses Alt+Down
- **THEN** the panel shows the next concept in the table's visible order

#### Scenario: New tab

- **WHEN** the user Ctrl+clicks a concept
- **THEN** its full page opens in a new browser tab

### Requirement: Connections between concepts

The app SHALL connect two concepts with a kind of connection that reads correctly from both sides, may have a direction and may carry its own label.

#### Scenario: Both sides

- **WHEN** Alert Fatigue is connected to Observability as "uses"
- **THEN** Observability lists Alert Fatigue under "used by"

#### Scenario: Same pair again

- **WHEN** the same two concepts are connected again with the same kind and direction
- **THEN** no second connection is created

### Requirement: Mentioned in

The app SHALL show on the page and in the side panel of a concept which concepts and questions link to it in their text, by kind and title, questions first. It SHALL leave out archived and deleted ones, and SHALL show nothing when there are none.

#### Scenario: Right after writing

- **WHEN** a text links to a concept, and the user opens that concept
- **THEN** the text's concept or question is listed, without reloading the page

#### Scenario: Open what mentions it

- **WHEN** the user clicks a concept or question in the list
- **THEN** its text opens at the first place with the link, in the side panel, or on the page if that shows the same text
- **AND** an answer stays hidden, and opens at that place once it is revealed

#### Scenario: The link is removed

- **WHEN** the last link to a concept is removed while the concept is shown
- **THEN** "Mentioned in" disappears

#### Scenario: Mentioned in an answer

- **WHEN** the answer to a question links to a concept
- **THEN** the concept names the question, but shows nothing of its answer

#### Scenario: The server cannot be reached

- **WHEN** it cannot be found out where a concept is mentioned
- **THEN** the app says so and offers another attempt, instead of looking as if there were no mentions

### Requirement: Archiving and deleting

The app SHALL leave archived concepts out of tables, search, suggestions and exploration, while boards keep showing them, and SHALL delete a concept together with its board positions and connections but without its questions.

#### Scenario: Undo a deletion

- **WHEN** the user deletes a concept and chooses Undo
- **THEN** the concept returns with its document, connections and board positions

### Requirement: Correcting dates

The app SHALL let the user change when a concept, question or board was created and modified, from its properties, the tables and the board's menu.

#### Scenario: Until the next edit

- **WHEN** the user sets the modification date and edits the item later
- **THEN** the creation date stays as chosen, and the modification date becomes the time of the edit

#### Scenario: Impossible dates

- **WHEN** a date lies in the future, or the item would be modified before it was created
- **THEN** the reason is shown and nothing can be saved

#### Scenario: Undo

- **WHEN** the user chooses Undo after changing dates
- **THEN** the previous dates return, unless the item was edited in the meantime
