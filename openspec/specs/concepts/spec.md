# Concepts

## Purpose

Everything that the user keeps is a concept: an idea, a wiki, a question, a template. It has a name, one page, topics and fields. Everything else in the app is about concepts.

## Requirements

### Requirement: Creating with a name

The app SHALL create a concept from nothing but a name, and fill in everything else with a default. The name can have several lines.

#### Scenario: From a table view

- **WHEN** the user types a name into the last row of a table view and presses Enter
- **THEN** the concept is there with what the filter of this table view asks for, and the next name can be typed at once

#### Scenario: With "+ New"

- **WHEN** the user presses "+ New", chooses a concept, a question or a kind of drawing, types a name and presses Enter
- **THEN** its page opens, and for a drawing the empty drawing on the full screen

#### Scenario: From words or a node

- **WHEN** the user chooses "Point to a concept" in the note of words on a page, or for a node of a drawing, and takes the new one
- **THEN** the words lead to a new concept that has the topics of this page
- **AND** the note that was there becomes the first text of its page
- **AND** one Ctrl+Z takes all of it back

#### Scenario: Words of which the concept exists

- **WHEN** he takes a concept that exists
- **THEN** the words lead to it and keep their note, and its page stays as it is

### Requirement: A name of its own

No two concepts of a workspace SHALL have the same name, whatever their types. [Other names](#requirement-other-names) count as well. All lines of it count, and accents do. Capitals, spaces at the ends, several spaces in a row and the way in which accents are stored do not. The trash, the other workspace and names without words SHALL NOT count.

#### Scenario: A name that exists is typed

- **WHEN** the user types a name that another concept has, for a new concept or to rename one
- **THEN** one sentence at the field says so and offers to open that one
- **AND** Enter changes nothing, and what was typed stays in the field

#### Scenario: A question on a page

- **WHEN** the name that is typed for a new question exists
- **THEN** the concept that has it can be put on the page instead

#### Scenario: Nobody can be asked

- **WHEN** a concept is duplicated, comes back from the trash, by undo or with an earlier name, or is made for a text that had lost its concept, and another one has its name
- **THEN** it gets a number behind the first line of its name, such as "Kafka (2)", and a message says so
- **AND** if it was one of its other names, it is left out instead

#### Scenario: Two computers use the same name

- **WHEN** a concept is made or renamed without a connection, and another computer saves one with this name before that
- **THEN** both are kept, and the one that is saved second gets the number, on all computers
- **AND** it can still be undone

#### Scenario: Equal names from before

- **WHEN** a backup has two concepts with the same name
- **THEN** both are there as they were, until the user renames one of them

### Requirement: Other names

A concept SHALL be able to have other names, such as "K8s" for "Kubernetes", as many as the user likes. It SHALL stay one concept with one page. Every list in which a concept is looked for by name SHALL find it by each of them, and say by which. What is written in texts and drawings SHALL stay as it is.

#### Scenario: Adding and taking away

- **WHEN** the user opens "Other names" on the page of a concept or in a table, types a name and presses Enter
- **THEN** it is added, and the field is ready for the next one
- **AND** Backspace in the empty field, or the × of a name, takes one away, and Ctrl+Z brings it back

#### Scenario: Another name that is taken

- **WHEN** he types a name that is another name of a concept, for a new concept, to rename one or as another name
- **THEN** one sentence says of which one, such as "“K8s” is another name of Kubernetes", and nothing is changed

#### Scenario: Renaming to another name

- **WHEN** he renames "Kubernetes", which is also called "K8s", to "K8s"
- **THEN** that is its name, and it has one other name less

#### Scenario: Looking for it

- **WHEN** he types "K8s" in the search, after "@", for "Point to a concept", a line or a question on a page
- **THEN** "Kubernetes · K8s" comes first, and no new concept is offered
- **AND** after "@", the words in the text are "K8s"

#### Scenario: Two computers

- **WHEN** two computers add other names to the same concept, one of them without a connection
- **THEN** the concept has all of them

### Requirement: Types

A concept SHALL have one type, which can be changed at any time without losing anything. Ready-made are idea, wiki, question and template, and the user can add his own. Life SHALL NOT have the type "question".

#### Scenario: A question

- **WHEN** a concept has the type "question"
- **THEN** its name is the question, and its page is the answer

#### Scenario: A template

- **WHEN** a concept has the type "template"
- **THEN** an empty page offers to begin with a copy of its text
- **AND** it appears only in table views that ask for templates

#### Scenario: Deleting a type

- **WHEN** the user deletes a type of his own
- **THEN** its concepts stay, without a type, and get it back when it is brought back
- **AND** "question" and "template" cannot be deleted

### Requirement: Ready-made fields

Every concept SHALL have topics, a status, a priority, and the dates on which it was created and modified. In Tech it SHALL also have the last result, the date of it, and "Missed", a note of what the user did not remember. "Used in" SHALL say in how many drawings, links and lines it appears.

#### Scenario: The priority of a new concept

- **WHEN** a concept is made, and neither the user, the filter nor the table view says otherwise
- **THEN** its priority is medium, because low is for what he may delete later

#### Scenario: Status and last result

- **WHEN** the user practices a concept
- **THEN** its last result changes, and its status does not, because that is about the page

#### Scenario: Correcting a date

- **WHEN** the user corrects when a concept was created, modified or practiced last
- **THEN** that is the date from then on, unless it is in the future or modified would be before created
- **AND** the next change of the concept sets "modified" to now

### Requirement: Fields of the user

The user SHALL be able to add fields that hold choices (one or several), a text, a number or a day, and to rename, order and delete them. A field belongs to the workspace, its value to the concept. At once it SHALL be a column, a filter and a sorting.

#### Scenario: A new field

- **WHEN** the user adds a field with "+" behind the last column
- **THEN** it is a column of this table view only, and the other ones can show it
- **AND** the page of a concept shows every field that has a value

#### Scenario: A choice while choosing

- **WHEN** the user types a name that does not exist while he chooses
- **THEN** he can create it there, and rename, color, order and delete choices in the same list

#### Scenario: Deleted and brought back

- **WHEN** the user deletes a field or a choice and brings it back
- **THEN** every concept has the value that it had

### Requirement: Topics

Topics SHALL be a tree of labels with a name and a color. A concept can have several, and gets only the nearest one. They have no page.

#### Scenario: Asking for a topic

- **WHEN** the user filters by "Java"
- **THEN** concepts of every topic below Java are found as well, and each concept is listed once

#### Scenario: Moving

- **WHEN** the user moves a topic into another one
- **THEN** everything below it goes along, and it cannot be moved into itself

#### Scenario: Deleting

- **WHEN** the user deletes a topic
- **THEN** no concept is deleted: its concepts and the topics in it get the one above

### Requirement: The page of a concept

The app SHALL show a concept on the right side of what the user is looking at, or in the whole window: its name and fields, its page, its lines, and in which drawings and pages it appears. In Tech it SHALL also show every result of practice with its date.

#### Scenario: From a table

- **WHEN** the user clicks the name of a concept
- **THEN** its page opens on the right, and the table stays visible
- **AND** Alt+Up and Alt+Down lead to the one before and after it in the table

#### Scenario: Where it appears

- **WHEN** a concept is a node of a drawing, or a page links to it
- **THEN** its page names both, and a click leads to this place

#### Scenario: Something that does not exist

- **WHEN** the address of a concept that was deleted is opened
- **THEN** the app says so and leads to the trash
