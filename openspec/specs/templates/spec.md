# Templates

## Purpose

Texts of the same kind have the same headings. A template keeps them, so that a new answer or concept starts with them, and the user
changes them as he finds out what works for him. Every workspace has templates of its own.

## Requirements

### Requirement: Starting an empty text

An empty text of a concept, question or attempt SHALL offer the templates that have a text in one quiet line below the cursor, in the order of the user. It SHALL disappear with the first letter without moving anything, and nobody SHALL have to dismiss it.

#### Scenario: Start with a click

- **WHEN** the user opens a question without an answer and clicks "Design problem"
- **THEN** its headings are in the answer, and the cursor is in the empty line below the first one

#### Scenario: Start with the keyboard

- **WHEN** the cursor is in an empty text and the user presses Tab, the arrow keys or Tab to go on, and Enter
- **THEN** the chosen template is inserted, and he types on below the first heading

#### Scenario: Take it back

- **WHEN** the user presses Ctrl+Z after a template was inserted
- **THEN** the text is empty, and offers the templates again

#### Scenario: Just begin to write

- **WHEN** the user types into an empty text
- **THEN** the line is gone, and nothing else on the page has moved

#### Scenario: Many templates

- **WHEN** there are more than five templates
- **THEN** the line shows five, and "…" has the others and leads to all of them

#### Scenario: A template with topics

- **WHEN** the user starts the empty text of a concept with a template that has topics
- **THEN** the concept has them as well, in addition to its own

### Requirement: A new concept from a template

The app SHALL create a concept that begins with the text and the topics of a template: with "New concept from …" in Ctrl+K, and with "Use template" on the page of the template. In the Wiki, the sidebar and the button "New" SHALL offer it as well. It SHALL ask for the title first, and be one step for undo.

#### Scenario: Use a template

- **WHEN** the user chooses "New concept from “Pattern”" and types a title
- **THEN** the concept opens with the headings of "Pattern", ready for writing

### Requirement: Inserting into a text

The "/" menu SHALL offer every template that has a text, in all texts. It SHALL insert the template at the cursor and change nothing that is written there already.

#### Scenario: Headings below an introduction

- **WHEN** the user has written an introduction, and chooses a template from the "/" menu in the line below
- **THEN** the introduction stays, and the headings follow it

### Requirement: A copy

What was started with a template SHALL be independent of it, with its drawings, diagrams and the notes in them. Changing or deleting the template SHALL NOT change any text, and writing in the text SHALL NOT change the template.

#### Scenario: A better template

- **WHEN** the user has started an answer with "Design problem", and later adds a heading to the template
- **THEN** the answer stays as it is, and the next one starts with the new heading

### Requirement: Saving a text as a template

The menu of a concept or question SHALL make a template of its text, with its diagrams and topics: either of all of it, or only of its headings. The name SHALL be that of the concept or question until the user types another one. The text itself SHALL stay as it is.

#### Scenario: An answer that turned out well

- **WHEN** the user chooses "Save as template…" for a question, types a name, ticks "Only the headings" and saves
- **THEN** there is a template with the headings of the answer, each with an empty line below, and a message offers to open it
- **AND** a heading that folds has its empty line inside, and the part opens when writing begins there

#### Scenario: Only a part

- **WHEN** the user selects a part of the text of a concept and chooses "Save as template…" in the menu of the handle beside it
- **THEN** the template has this part, and no topics

#### Scenario: Nothing to save

- **WHEN** a concept has no text
- **THEN** the entry cannot be chosen, and says why

### Requirement: Topics of a template

A template SHALL be able to have topics, in an order: those that a concept gets when it is started with it. They SHALL be kept by history, trash and every backup, and SHALL NOT count as something that is filed under the topic.

#### Scenario: A topic that is deleted

- **WHEN** the user deletes a topic that a template has
- **THEN** the template no longer has it, everything else about the template stays, and Undo brings both back

#### Scenario: Templates from before they had topics

- **WHEN** the app opens or restores such a template
- **THEN** it has none

### Requirement: Managing templates

The settings SHALL show all templates with their first lines, and in the Wiki the sidebar SHALL list them too. The user SHALL be able to add, write, rename, sort and delete them. A template SHALL have a page of its own, which is the page for reading (see `documents`), with its name, its topics and a sign that it is a template.

#### Scenario: Write a template

- **WHEN** the user opens a template and writes, also with diagrams
- **THEN** all of it is saved as in every other text, and the next text that is started with it has it

#### Scenario: An address from before

- **WHEN** the user opens the address that a template had in the settings
- **THEN** he is on its page

#### Scenario: Delete by mistake

- **WHEN** the user deletes a template
- **THEN** a message offers Undo, and the trash keeps the template with its text

### Requirement: Templates from the beginning

New data, data from before templates existed and backups from that time SHALL have four templates: "Design problem", "Pattern", "Coding problem" and "Story". They SHALL consist of headings with empty lines, and SHALL be like all others: one that was changed or deleted SHALL stay so. The Wiki SHALL begin without any.

#### Scenario: Not wanted

- **WHEN** the user deletes "Story", and later restarts or updates the app, or restores a backup that he has made since
- **THEN** "Story" does not come back

### Requirement: Templates are not knowledge

Templates SHALL NOT appear in tables, the search, practice, the graph, "Mentioned in" or the numbers of what the user knows. They SHALL be part of every backup, have the same history and trash as other texts, and be the same in every tab.

#### Scenario: Look for a heading

- **WHEN** the user searches for a word that only a template has
- **THEN** nothing is found

### Requirement: Templates for programs

A program with a key or a connected AI SHALL be able to read all templates with their text, so that what it writes for the user has his headings. If it may write, it SHALL be able to create, change, sort and delete them as well, and to give them topics.

#### Scenario: An agent writes an answer

- **WHEN** an agent is asked to write the answer of a design problem, and reads the templates first
- **THEN** it gets the headings of "Design problem" as the user has them now
