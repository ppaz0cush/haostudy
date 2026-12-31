# Wiki

## Purpose

The user learns system design by reading and writing long texts with diagrams beside them. They are for understanding, not for being asked, and stay apart from the concepts for interviews. The Wiki is a workspace of its own for them. A text in it is called a wiki. It is a concept like everywhere else, so everything that concepts can do, a wiki can do as well.

## Requirements

### Requirement: A workspace for texts

The app SHALL have a third workspace, the Wiki, with wikis, tags, pages, saved views, templates, drawings and files of its own. Its addresses SHALL begin with `/wiki`. Nothing of the other workspaces SHALL be found or shown there, and nothing of it in the others (see `draft`).

#### Scenario: Going to the Wiki

- **WHEN** the user presses G and then W, or chooses "Wiki" in the menu at the top of the sidebar
- **THEN** the Wiki opens at the place where this tab was the last time
- **AND** G and then W lead back again

#### Scenario: Searching

- **WHEN** the user searches in one of the workspaces for a word that only a wiki has
- **THEN** it is found in the Wiki only

#### Scenario: Copying

- **WHEN** the user copies a part of a wiki, with a diagram, and pastes it into a concept
- **THEN** the concept has a copy of its own, and changing one does not change the other

### Requirement: Only what texts need

The Wiki SHALL have no questions, practice, revision, boards, exploration, connections or kinds of connection, and SHALL not offer them anywhere: not in the sidebar, menus, commands, settings or the list of shortcuts. A wiki SHALL show no status and no priority. Topics are called tags there. The Wiki SHALL begin empty, without templates.

#### Scenario: An address of something that it does not have

- **WHEN** the user opens `/wiki/questions` or `/wiki/boards`
- **THEN** the app says that this page does not exist there

#### Scenario: A program wants to create a question there

- **WHEN** a program or an AI saves a question, a board or a connection in the Wiki
- **THEN** nothing is stored, and the answer says that the Wiki does not have them and what it has

### Requirement: The list of wikis

The Wiki SHALL list its wikis in the table that Knowledge has, with the same filters, sorting, groups, columns, cards, saved views, and pages in the sidebar (see `knowledge` and `pages`).

#### Scenario: New wiki

- **WHEN** the user presses C, types a title and presses Enter
- **THEN** the wiki is opened on its page, and what is typed next goes into its text

#### Scenario: From a template

- **WHEN** the Wiki has templates, and the user clicks "New" above the table
- **THEN** a menu offers a blank wiki and each of the templates

#### Scenario: Opening a row

- **WHEN** the user opens a wiki from the table, from the search, or from a link in a text
- **THEN** its whole page opens, and Back leads to where the user came from

### Requirement: The page of a wiki

The app SHALL show a wiki on the page for reading (see `documents`), at first with its outline beside it and without being changed. Above the text SHALL be the title, a description, its tags, its pages, and when it was modified and created. Above the outline SHALL be the way to it: Wiki and the pages that it is on.

#### Scenario: Only reading

- **WHEN** the page shows "View"
- **THEN** nothing on it can be changed by typing or by accident, neither the title nor the text
- **AND** "Edit" makes everything on it editable, also the outline and the diagrams

#### Scenario: A tag

- **WHEN** the user clicks a tag of a wiki
- **THEN** the table opens with all wikis that have it

#### Scenario: A new wiki from within a text

- **WHEN** the user types "@" and a name that does not exist, and chooses to create it
- **THEN** the new wiki is on the same pages and has the same tags as the one that it was created in

### Requirement: Templates in the sidebar

The sidebar of the Wiki SHALL list its templates below the wikis, with a button for a new one, one for a new wiki from each of them, and their menu (see `templates`).

#### Scenario: Starting with a template

- **WHEN** the user clicks "New wiki from …" beside a template and types a title
- **THEN** a wiki with a copy of the text and with the tags of the template is opened, ready for writing
