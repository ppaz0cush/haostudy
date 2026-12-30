# Render

## Purpose

A place for pages of HTML that an AI has made, such as a visualization of a concept. Everybody who has the link of a page can open it. Render has nothing to do with the notes: neither of both turns up in the other.

## Requirements

### Requirement: Everybody with the link can open a page

Every page SHALL have an address of its own, `https://render.<name>.workers.dev/<link>`, which never has to be renewed. It SHALL show the page in the whole window, exactly as its HTML was added, without a password and without anything around it. Nothing else SHALL be found there, and search engines SHALL be asked not to list it.

#### Scenario: Somebody else

- **WHEN** somebody who has never signed in opens the link of a page
- **THEN** he sees the page, also when it is archived

#### Scenario: Another address there

- **WHEN** somebody opens an address that no page has
- **THEN** he reads that there is no page, and nothing says whose pages these are or which there are

#### Scenario: New HTML

- **WHEN** the HTML of a page was replaced
- **THEN** whoever opens or reloads its link sees the new one

#### Scenario: HaoStudy does not answer

- **WHEN** the page cannot be read at the moment
- **THEN** he reads that, and that he can try again in a few minutes

### Requirement: The list

`/render` SHALL list all pages behind the password of the app, the newest first, with title, link, size and dates. Active and archived pages SHALL be apart. Archiving SHALL only tidy the list.

#### Scenario: Opening a page

- **WHEN** the user clicks on a page
- **THEN** it opens at its public address in a new tab of the browser

#### Scenario: Copying a link

- **WHEN** the user presses "Copy link" in a row, or in the bar for several pages that are selected
- **THEN** the public addresses are in the clipboard, one in each line

#### Scenario: Searching

- **WHEN** the user searches for words of a title or a link, with or without accents
- **THEN** he finds them among the active and the archived pages, and sees which are archived

### Requirement: Adding pages

The user SHALL be able to add pages by dropping `.html` files anywhere, with Ctrl+V when HTML is copied, or with "Add page", which takes files and any HTML. They SHALL be public at once. The title SHALL come from the page, or else from the file, and the link from the name of the file.

#### Scenario: Several files, and one that is no page

- **WHEN** the user drops several files, and one of them is no HTML or empty
- **THEN** the others are added, and the app says which was not, and why

#### Scenario: Something else is copied

- **WHEN** the user presses Ctrl+V, and the text does not begin like a whole page
- **THEN** nothing becomes public, and the app says why

#### Scenario: Another page has the link

- **WHEN** new HTML would get the link of a page that is there
- **THEN** the user chooses: it takes the place of that page, which keeps its title and link, or it gets a link of its own, or it is not added

#### Scenario: It cannot be sent

- **WHEN** there is no connection, or the server refuses it
- **THEN** it stays above the list as not public yet, with the reason, and the user can try again
- **AND** the browser asks before the page is closed

#### Scenario: Asking an AI for a page

- **WHEN** the user presses "Copy AI prompt"
- **THEN** his own prompt for a visualization is in the clipboard, word for word

### Requirement: Changing and deleting

The user SHALL be able to rename a page, change its link, replace its HTML, archive, restore and delete it. Nothing SHALL bring back HTML that was replaced or a page that was deleted, so the app SHALL ask before both.

#### Scenario: Another link

- **WHEN** the user changes the link of a page
- **THEN** he sees before what the address will be, and that the one from before stops working
- **AND** a link that another page has is refused

#### Scenario: Two tabs

- **WHEN** a page was changed or deleted in another tab or on another computer
- **THEN** the list shows it when the user comes back to it, and a change of a page that is gone says so

### Requirement: Taking pages along

The user SHALL be able to download one page as its HTML, and all of them in one archive. Adding that archive, or the one of the site from before, SHALL bring them back with their titles, links and dates, and whether they are archived.

#### Scenario: A page of the archive is there already

- **WHEN** a page in the archive has the link of one in the list
- **THEN** the user is asked as with a single file

### Requirement: Apart from the notes

Render SHALL be the third tab at the top left, beside Main and Draft, also with G and V and with Ctrl+K. Nothing in it SHALL appear in the search, history, trash, AI activity or backups from the settings of a workspace. No AI and no program SHALL be able to list, add, change or delete pages.

#### Scenario: There and back

- **WHEN** the user goes from Main to Render and back
- **THEN** he is where he was, in both

#### Scenario: An AI or a program with a key

- **WHEN** it asks for the pages, or wants to add one
- **THEN** the server refuses it

### Requirement: A page cannot reach the notes

A page can run any script. It SHALL NOT be able to read or change anything in HaoStudy, also when the user is signed in with the same browser.

#### Scenario: A page asks HaoStudy for something

- **WHEN** a script in a page sends a request to HaoStudy, and the browser sends the session of the user along
- **THEN** the server refuses it before it does anything, and the page does not hear what it has said
