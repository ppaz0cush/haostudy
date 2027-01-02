# Tables

## Purpose

Folders and table views find concepts. They only show them and hold none, so they can be arranged, changed and deleted without any risk.

## Requirements

### Requirement: Folders

The left side SHALL have folders, as deep as the user likes, and nothing else that he has made. He SHALL be able to create, rename, move, order and delete every one of them, also those that were there from the beginning.

#### Scenario: Deleting a folder

- **WHEN** the user deletes a folder
- **THEN** the folders and table views in it go with it, no concept is deleted, and Undo brings all of it back

#### Scenario: Coming back

- **WHEN** the user opens the app without a page in the address
- **THEN** he is in the folder and table view that he has seen last

#### Scenario: Two computers move folders into each other

- **WHEN** two computers put two folders into each other at the same time
- **THEN** both folders stay visible, and one of them goes to the first level

### Requirement: Table views

A folder SHALL show its table views as tabs. Each has its own filter, sorting, columns with their widths, and order of practice, and every change of them SHALL be stored at once and be one step for undo.

#### Scenario: Several table views

- **WHEN** the user adds, renames, duplicates, moves or deletes a table view
- **THEN** the others stay as they are
- **AND** tabs for which there is no room are in a menu

#### Scenario: A narrow window

- **WHEN** the page of a concept is open beside the table, or the window is only 1,000 pixels wide
- **THEN** the names stay readable, and the filters need less room

### Requirement: Filters

A table view SHALL have simple filters for every field, also for those of the user and for columns that are hidden, and an advanced filter with "and", "or", "not" and one level of groups. Both SHALL apply together.

#### Scenario: What can be asked

- **WHEN** the user filters by a field
- **THEN** he can ask of choices, such as the topic, the type and a field of his own, whether it is, is not, is empty or is not empty, and of the status, the priority and the last result, which always have a value, whether it is or is not; of a text whether it contains something; of a number whether it is equal, more or less; and of a day whether it is before, after or within the last days

#### Scenario: A name that nobody has

- **WHEN** the words in "Filter by name" leave no concept
- **THEN** the button in the empty table clears the words alone, and the rest of the filter stays

#### Scenario: A filter that an AI has set

- **WHEN** an AI or a program asks for something that the buttons of every day can say, such as a priority that is not low
- **THEN** the button of that field says so, and can change it and take it away

#### Scenario: The last days

- **WHEN** a filter asks for the last 7 days
- **THEN** it means the last 7 days whenever the table view is opened, also next year

#### Scenario: Something in it was deleted

- **WHEN** a filter names a topic or choice that was deleted, or a condition is only half chosen
- **THEN** this part is left out, and the rest still counts

#### Scenario: Used nowhere

- **WHEN** the user asks for concepts that are used in 0 places
- **THEN** he finds those that no drawing, link or line leads to
- **AND** the table waits for the server instead of guessing

#### Scenario: Templates

- **WHEN** a filter does not ask for the type "template"
- **THEN** no template is listed

### Requirement: What a new concept gets

A concept that is created in a table view SHALL get what its filter asks every concept for. For the rest, the user SHALL be able to choose in the menu of a column what new concepts get.

#### Scenario: Filtered by a topic

- **WHEN** a table view asks for the topic Kafka, and the user adds a concept to it
- **THEN** the concept has this topic and stays visible

### Requirement: Changing in the table

The user SHALL be able to change every field of a concept in its cell, and those of several selected concepts at once.

#### Scenario: Several at once

- **WHEN** the user selects several concepts and adds a topic
- **THEN** each gets this topic and keeps its others, in one step for undo

#### Scenario: While a row is being changed

- **WHEN** a change moves a row to another place or out of the filter
- **THEN** it does not disappear under the hands of the user

#### Scenario: With the keyboard

- **WHEN** the user presses the arrow keys on a page with a table
- **THEN** they lead to its rows, Enter opens one, X selects it, and single letters change its fields

#### Scenario: Thousands of concepts

- **WHEN** a table view has thousands of rows
- **THEN** scrolling, filtering and sorting stay immediate

### Requirement: Example content

An empty workspace SHALL offer example content, which shows how everything works together, and SHALL never add it on its own.

#### Scenario: Looking around

- **WHEN** the user chooses "Add example content" in an empty table
- **THEN** there are concepts with pages, drawings, lines, folders and table views
- **AND** what was there before can be brought back in the settings
