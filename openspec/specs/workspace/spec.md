# Workspace

## Purpose

The frame around all capabilities: navigation, search, side panel, keyboard and appearance.

## Requirements

### Requirement: Addresses

Every page SHALL have an address that says in which workspace it is: under `/main` for the main one, under `/draft` for [Draft](../draft/spec.md), and under `/wiki` for the [Wiki](../wiki/spec.md). An address without any of them SHALL lead to the same place under `/main`, for ever. What programs and AIs use SHALL stay at its addresses without `/main`.

#### Scenario: An address from before

- **WHEN** the user opens `/questions/qst_1?peek=concept:cpt_1#block`, from a bookmark, a text or an old tab
- **THEN** he is at `/main/questions/qst_1?peek=concept:cpt_1#block`, with the same page, side panel and passage
- **AND** "Back" leads to where he was before, and not to the old address

#### Scenario: Only the website

- **WHEN** the user opens the app without a path
- **THEN** he is at Knowledge in the main workspace

#### Scenario: A page that does not exist

- **WHEN** the user opens `/main/made-up` or `/mainland`
- **THEN** the app says that there is no page at this address, and stays there

#### Scenario: Giving an address away

- **WHEN** the user copies a link, or opens something in a new tab
- **THEN** its address has the workspace in it

### Requirement: Sidebar

The app SHALL lead to Knowledge, Questions, Boards and Revision in the sidebar, with the pages that the user has put into the first three as trees. It SHALL remember what is folded, and whether the sidebar is collapsed to icons. At the top it SHALL lead to the other workspaces and to [Render](../render/spec.md). In [Draft](../draft/spec.md) it leads to Boards and Knowledge only, with Boards first because he mostly uses these, and in the [Wiki](../wiki/spec.md) to the wikis and their templates.

#### Scenario: Where am I?

- **WHEN** the user comes to one of his pages from somewhere else, such as Ctrl+K
- **THEN** the tree shows it, and it is marked
- **AND** when the user folds the tree above it, what is still visible above it is marked

### Requirement: Search and commands

The app SHALL find concepts, pages of the user, topics, boards and questions from any page and run common commands, opened with Ctrl+K. It SHALL find them by
title, and by what is written in their texts, drawings, descriptions and notes, as people type words: upper or lower case, with or without
accents, only the beginning of a word, several words in any order.

#### Scenario: Faster than the list

- **WHEN** the user types and presses Enter before the list shows what fits to the words
- **THEN** the first entry for these words opens, and never one from the list before
- **AND** the same is true while the search loads what is on a board
- **AND** when nothing fits, or a filter changes meanwhile, this Enter is forgotten, and nothing opens later without another one

#### Scenario: Open a result

- **WHEN** the user chooses a concept or question
- **THEN** it opens in the side panel on top of the current page, and a wiki on a page of its own

#### Scenario: Words inside of a text

- **WHEN** the words are only in the text of a concept, or in a drawing there
- **THEN** the result shows the passage around the words with the words emphasized
- **AND** choosing it opens the concept at this passage, which is marked for a moment, also in a new tab with Ctrl+Enter
- **AND** when that concept is the page itself, the page goes to the passage instead of opening the same text beside it

#### Scenario: Words in a diagram

- **WHEN** the words are only in the note of a box
- **THEN** choosing the result opens the text with the diagram and this note

#### Scenario: Words in an answer

- **WHEN** the words are only in the answer or in the note of a question
- **THEN** the result says so without showing the passage
- **AND** the question opens with its answer hidden as always, and shows the passage as soon as the user reveals the answer

#### Scenario: Results from texts arrive later

- **WHEN** results from texts arrive while the user already looks at titles
- **THEN** they come after everything that was there, nothing moves, and the selected result stays selected
- **AND** something that is found by title does not appear a second time

#### Scenario: What was written just now

- **WHEN** the user searches for something typed a moment ago
- **THEN** it is found, because the app saves before it searches

#### Scenario: Very many new texts

- **WHEN** very many texts were added at once, for example by restoring a backup
- **THEN** the app says that it is still searching until all of them are searched, and nothing is left out without a word

#### Scenario: No connection

- **WHEN** the server cannot be reached
- **THEN** titles are still found, and one line says that texts cannot be searched now

#### Scenario: Typing at once

- **WHEN** the user presses Ctrl+K while writing and types on without waiting
- **THEN** every letter goes into the search and none into the text

### Requirement: Filters of the search

The search SHALL find everything unless the user chooses filters under its field: types of things, boards, topics, pages, and titles only instead of texts too. Several values of one filter SHALL mean
any of them, and different filters all of them. What belongs to a board, a topic or a page SHALL be found together with that itself. Filters SHALL count for titles and for texts in the same way, hold until the
search is closed, and be visible as long as they are on.

#### Scenario: No filter

- **WHEN** the user opens the search and chooses nothing
- **THEN** everything is found, in the order and with the commands as if there were no filters

#### Scenario: What is on a board

- **WHEN** the user chooses a board
- **THEN** the concepts on it are found, and for a drawing the concepts and questions that its shapes lead to

#### Scenario: What is on a page

- **WHEN** the user chooses one of his pages
- **THEN** what he has put there is found, and not what is only on a page in it

#### Scenario: Filters without words

- **WHEN** a filter is on and nothing is typed
- **THEN** what fits is listed by title, and the list says how many there are in all

#### Scenario: Commands

- **WHEN** a type, a board, a topic or a page is chosen
- **THEN** no commands are listed

#### Scenario: Nothing found

- **WHEN** nothing fits while filters are on
- **THEN** the search says that this is because of the filters, and offers to search everything

#### Scenario: Removing all filters

- **WHEN** the user presses "Clear filters" or its shortcut
- **THEN** everything is found again, with the words that he has typed

#### Scenario: A drawing that cannot be loaded

- **WHEN** a board that is a drawing is chosen while the server cannot be reached
- **THEN** the search says that this board cannot be used as a filter now, offers another attempt, and does not say that nothing was found

#### Scenario: Draft

- **WHEN** the user searches in Draft
- **THEN** questions are not offered as a type

### Requirement: Search templates

The user SHALL be able to save the filters of the search under a name, choose them again with one click, and let the search begin with one of these templates. They SHALL be the same on all his computers,
belong to the workspace in which they were made, and contain no words. He SHALL be able to rename, replace, move and delete them in the search and in the settings.

#### Scenario: Save filters

- **WHEN** a filter is on, and the user chooses "Save as template…", types a name and presses Enter
- **THEN** the template stands above the filters, and is marked as long as its filters are the present ones

#### Scenario: Begin with a template

- **WHEN** the user has chosen "Begin with this" for a template
- **THEN** every search in this workspace begins with its filters
- **AND** commands that fit the words are still listed, after the results, until he changes a filter

#### Scenario: Two computers

- **WHEN** a template is added on each of two computers at the same time
- **THEN** both are there on both

#### Scenario: Something in it was deleted

- **WHEN** a board, topic or page was deleted that a template names
- **THEN** the filter says so and still counts, so the search never finds everything instead

#### Scenario: Delete a template

- **WHEN** the user deletes a template and presses "Undo" in the message
- **THEN** it is back in its place, and the search begins with it again if it did before

#### Scenario: Backups

- **WHEN** the user downloads a backup of the main workspace
- **THEN** it contains the templates of both workspaces, because they are settings

### Requirement: Stable addresses

The app SHALL give every concept, question, template, board, page of the user, topic tab and exploration an address that survives renaming, reloads and the back button.

#### Scenario: Side panel

- **WHEN** the page is reloaded with the side panel open
- **THEN** the panel and the page behind it are restored

### Requirement: Address of a passage

The app SHALL give every block of a text an address: that of its concept, question or template, followed by `#` and the id of the block. Diagrams, their layers and the notes of
boxes have such addresses as well, and a box has that of its layer with `?box=` in it (see `diagrams`). It
stays the same when the text around it changes. Opening it SHALL scroll to the passage and mark it for a moment, on the page and
in the side panel.

#### Scenario: Link to a passage

- **WHEN** the user copies the address of a passage from the browser, writes it into another text as a link, and follows it
- **THEN** the side panel shows the concept or question at this passage, also when it showed another part of it before

#### Scenario: Passage in a toggle

- **WHEN** the passage is inside of a toggle that is closed
- **THEN** the toggle is opened

#### Scenario: Deleted passage

- **WHEN** the block does not exist any more
- **THEN** the text is shown from its beginning, without an error

### Requirement: Keyboard use

The app SHALL offer shortcuts for frequent actions, list them in one place, and ignore them while the user is typing. A button or link that has the focus SHALL keep the keys that press it or move on from it.

#### Scenario: Help

- **WHEN** the user presses the question mark key
- **THEN** all shortcuts are listed by area

#### Scenario: Focused button

- **WHEN** the user moves to a button with the keyboard and presses Enter, Space or Tab
- **THEN** the button is pressed or the focus moves on, and no shortcut runs

#### Scenario: Choices next to each other

- **WHEN** the user moves to a choice whose options are all visible, such as the theme, the order of a practice session or the color of a topic, and presses an arrow key
- **THEN** the next option is chosen at once, and Tab moves on to the next control instead of the next option
- **AND** colors that were tried right after each other are taken back in one step

### Requirement: Undo

The app SHALL undo and redo the latest changes with Ctrl+Z and Ctrl+Shift+Z on every page, wherever the focus is except in a text field, and SHALL offer Undo in the message after deleting something. It SHALL say what was undone or redone, in one message that is replaced while the keys are pressed repeatedly.

#### Scenario: Message with an offer to undo

- **WHEN** something was deleted and the user presses Ctrl+Z instead of the button in its message
- **THEN** that message disappears, and another one names what was undone

#### Scenario: Text fields

- **WHEN** the user presses Ctrl+Z inside a document
- **THEN** only the text in that document is undone

#### Scenario: Something new that was worked on since

- **WHEN** the user takes back that a concept, question, board, topic or kind of connection was created, with Ctrl+Z or with Undo in a message, after it was changed or used
- **THEN** all of it stays, and a message says that it was kept and why

#### Scenario: Something deleted that others have changed around

- **WHEN** the user takes back a deletion after a topic, concept or kind that belonged to it was deleted, too
- **THEN** it returns without them, and a connection becomes "related to"

#### Scenario: Nothing changed

- **WHEN** an action leaves everything as it was, such as arranging a board twice
- **THEN** Ctrl+Z takes back the step before it

#### Scenario: Back to the beginning

- **WHEN** the user creates something, changes it, and undoes all of this step by step
- **THEN** it is gone, as before

#### Scenario: Redo ends with something new

- **WHEN** the user undoes a step that was not done on a board, and then does something new, there or on a board
- **THEN** the undone step cannot be redone any more, on any page

### Requirement: Appearance

The app SHALL offer a dark and a light theme, dark by default, and settings for size and density. In both themes, text SHALL have a contrast of at least 4.5 to 1, also hints and numbers next to it, unless it is dimmed because something else is in focus.

#### Scenario: Change the theme

- **WHEN** the user switches the theme
- **THEN** it applies at once everywhere, including editor and canvas, and is remembered

#### Scenario: Another computer

- **WHEN** the user opens the app on another computer, or returns to it there
- **THEN** it looks and behaves as chosen last, on whatever computer that was
- **AND** what belongs to one screen, such as filters, zoom and widths, stays as it was there

#### Scenario: Without a connection

- **WHEN** the server cannot be reached while the user changes a setting
- **THEN** it applies at once, and the server is told later

#### Scenario: A page that stays open

- **WHEN** a page says "just now" or "5m ago" and stays open
- **THEN** that goes on with the time, and pointing at it shows the exact time

### Requirement: A window of its own

The browser SHALL be able to install the app, with a name and an icon, so that it opens in a window without tabs and an address bar. The app SHALL NOT work differently there.

#### Scenario: Installed

- **WHEN** the user installs the app from the address bar of Edge or Chrome, and opens it from the start menu
- **THEN** it has a window of its own whose frame has the color of the theme
- **AND** the same data as in the browser, without signing in again

### Requirement: Errors

The app SHALL tell the user when something did not work, and why. An error in one part SHALL NOT take the rest of the app away.

#### Scenario: An action fails in a way that nobody has expected

- **WHEN** an action fails, and nothing in the app handles that
- **THEN** the app says that it did not work, and names the reason

#### Scenario: A dialog cannot be shown

- **WHEN** a dialog, the side panel or a drawing cannot be shown
- **THEN** a message appears in its place, and the page behind it stays usable

#### Scenario: Nothing can be fetched

- **WHEN** the server cannot be reached any more
- **THEN** every page still opens

### Requirement: Running version

The app SHALL show in the settings which version is running: the commit it was built from, whether it contains changes that are in no commit, and when it was built.

#### Scenario: Check for an update

- **WHEN** the user opens the settings
- **THEN** the version and its time are below the list of settings
