# Workspace

## Purpose

The frame around all capabilities: the two workspaces, navigation, side panel, keyboard, undo and appearance.

## Requirements

### Requirement: Two separate workspaces

The app SHALL have two workspaces, Tech and Life, with the same features, except that Life has no practice. Nothing in one SHALL find, count, link or connect anything of the other. Each has its own folders, topics, fields, trash and backups. The kinds of line are one list for both ([lines](../lines/spec.md)). Settings and access are the same for both.

#### Scenario: Going to the other one

- **WHEN** the user chooses the other workspace at the top left, or presses G and D
- **THEN** he is where he was in it last, and everything that he has typed is kept

#### Scenario: Nothing is mixed

- **WHEN** the user searches, filters, writes "@" or points a node to a concept
- **THEN** only concepts of this workspace are offered

### Requirement: Addresses

Every page SHALL have an address that says in which workspace it is, `/tech` or `/life`, and that survives renaming, reloads and the back button. What programs and AIs use for Tech SHALL have no workspace in its path.

#### Scenario: Only the website

- **WHEN** the user opens the app without a path
- **THEN** he is in Tech, in the folder that he has seen last

#### Scenario: An address without a workspace

- **WHEN** the user opens `/concepts/cpt_1#block`
- **THEN** he is at `/tech/concepts/cpt_1#block`, and "Back" leads to where he was before

#### Scenario: From before Tech and Life

- **WHEN** the user opens something below `/main` or `/wiki`, or below `/draft`
- **THEN** he is at the beginning of Tech, or of Life

#### Scenario: A page that does not exist

- **WHEN** the user opens `/tech/made-up`
- **THEN** the app says that there is no page at this address, and stays there

#### Scenario: Giving an address away

- **WHEN** the user copies a link, or opens something in a new tab
- **THEN** its address has the workspace in it

### Requirement: Side panel

The app SHALL open a concept on the right side of the page that the user is on, and keep that page as it is. Both SHALL be part of the address.

#### Scenario: Reload

- **WHEN** the page is reloaded with the side panel open
- **THEN** the panel and the page behind it are restored

#### Scenario: In the whole window

- **WHEN** the user presses Ctrl+Shift+E, or opens the concept with Ctrl and a click
- **THEN** it has a page of its own, in the second case in a new tab

### Requirement: Address of a passage

The app SHALL give every block of a page an address: that of its concept, followed by `#` and the id of the block. It
stays the same when the text around it changes. Opening it SHALL scroll to the passage and mark it for a moment, on the page and
in the side panel.

#### Scenario: Link to a passage

- **WHEN** the user copies the address of a passage, writes it into another page as a link, and follows it
- **THEN** the side panel shows the concept at this passage, also when it showed another part of it before

#### Scenario: Passage in a toggle

- **WHEN** the passage is inside of a toggle that is closed
- **THEN** the toggle is opened

#### Scenario: Deleted passage

- **WHEN** the block does not exist any more
- **THEN** the page is shown from its beginning, without an error

### Requirement: Keyboard use

The app SHALL offer shortcuts for frequent actions, list them in one place, and ignore them while the user is typing. A button or link that has the focus SHALL keep the keys that press it or move on from it.

#### Scenario: Help

- **WHEN** the user presses the question mark key
- **THEN** all shortcuts are listed by area

#### Scenario: Focused button

- **WHEN** the user moves to a button with the keyboard and presses Enter, Space or Tab
- **THEN** the button is pressed or the focus moves on, and no shortcut runs

#### Scenario: Choices next to each other

- **WHEN** the user moves to a choice whose options are all visible, such as the theme, and presses an arrow key
- **THEN** the next option is chosen at once, and Tab moves on to the next control instead of the next option

### Requirement: Undo

The app SHALL undo and redo the latest changes with Ctrl+Z and Ctrl+Shift+Z on every page, wherever the focus is except in a text field, and SHALL offer Undo in the message after deleting something. It SHALL say what was undone or redone, in one message that is replaced while the keys are pressed repeatedly.

#### Scenario: Message with an offer to undo

- **WHEN** something was deleted and the user presses Ctrl+Z instead of the button in its message
- **THEN** that message disappears, and another one names what was undone

#### Scenario: On a page

- **WHEN** the user presses Ctrl+Z inside of a text
- **THEN** the last step in this text is undone, also when it has made a concept

#### Scenario: Something new that was worked on since

- **WHEN** the user takes back that something was created after it was changed or used
- **THEN** all of it stays, and a message says that it was kept and why

#### Scenario: Something deleted that others have changed around

- **WHEN** the user takes back a deletion after a topic, concept or kind of line that belonged to it was deleted, too
- **THEN** it returns without them, and a line becomes "related to"

#### Scenario: Nothing changed

- **WHEN** an action leaves everything as it was
- **THEN** Ctrl+Z takes back the step before it

#### Scenario: Redo ends with something new

- **WHEN** the user undoes a step and then does something new
- **THEN** the undone step cannot be redone any more, on any page

### Requirement: Appearance

The app SHALL offer a dark and a light theme, dark by default, and settings for size and density. In both themes, text SHALL have a contrast of at least 4.5 to 1, also hints and numbers next to it, unless it is dimmed because something else is in focus.

#### Scenario: Change the theme

- **WHEN** the user switches the theme
- **THEN** it applies at once everywhere, including editor and canvas, and is remembered

#### Scenario: Another computer

- **WHEN** the user opens the app on another computer, or returns to it there
- **THEN** it looks and behaves as chosen last, on whatever computer that was
- **AND** what belongs to one screen, such as zoom and widths, stays as it was there

#### Scenario: Without a connection

- **WHEN** the server cannot be reached while the user changes a setting
- **THEN** it applies at once, and the server is told later

#### Scenario: A page that stays open

- **WHEN** a page says "just now" or "5m ago" and stays open
- **THEN** that goes on with the time, and pointing at it shows the exact time

### Requirement: How it works

The settings SHALL begin with a page for looking up what the user has forgotten: how he sorts his pages by priority and status, then a diagram of the words of the app, and below it short lists of signs, rules and ways to do something, in simple words and for each workspace only what it has. It SHALL stay short, about 600 words besides the diagram, and say only what is true in the running version.

#### Scenario: Something forgotten

- **WHEN** the user has forgotten what a word, a sign or a status means, or how something is done that is not visible at once
- **THEN** he finds it on this page within seconds, and Ctrl+K leads to it

#### Scenario: A word of the app

- **WHEN** the user clicks a card in the diagram
- **THEN** one sentence says what it is, and only what belongs to it stays clear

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

#### Scenario: Which one is it?

- **WHEN** the user opens the settings
- **THEN** the version and its time are below the list of settings
