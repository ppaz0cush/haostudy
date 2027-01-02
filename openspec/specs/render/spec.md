# Render

## Purpose

A place for pages of HTML that an AI has made, such as a visualization of a concept or a roadmap with check boxes. Only the user can open a page, until he makes it public. Then everybody who has its link can. It also lists the concepts that he has [shared](../sharing/spec.md), so everything that is public stands in one place. Otherwise it has nothing to do with the notes.

## Requirements

### Requirement: Everybody with the link can open a page that is public

Every page SHALL have an address of its own, `https://render.<name>.workers.dev/<link>`, which never has to be renewed. When the page is public, it SHALL show it in the whole window, exactly as its HTML was added, without a password and without anything around it. Nothing else SHALL be found there, and search engines SHALL be asked not to list it.

#### Scenario: Somebody else

- **WHEN** somebody who has never signed in opens the link of a public page
- **THEN** he sees the page

#### Scenario: Another address there

- **WHEN** somebody opens an address that no page has, or that of a private page
- **THEN** he reads that there is no page, and nothing says whose pages these are or which there are

#### Scenario: New HTML

- **WHEN** the HTML of a page was replaced
- **THEN** whoever opens or reloads its link sees the new one

#### Scenario: HaoStudy does not answer

- **WHEN** the page cannot be read at the moment
- **THEN** he reads that, and that he can try again in a few minutes

### Requirement: Public or private

A new page SHALL be private. Every page SHALL say whether it is public or private, and the user SHALL change that with "Make public" and "Make private", also for several pages at once. Nothing else SHALL make a page public: not renaming, another link or new HTML. Pages that were there before they could be private SHALL stay
public. The link SHALL be the same in both cases.

#### Scenario: A stranger and a private page

- **WHEN** somebody opens the link of a private page, in whatever way
- **THEN** he gets exactly the answer of a page that does not exist

#### Scenario: Making it private again

- **WHEN** the user makes a public page private
- **THEN** whoever opens or reloads its link finds nothing from then on

#### Scenario: Only the public ones

- **WHEN** the user chooses "Public" or "Private" above the list
- **THEN** only those are shown, also while searching, after a reload, and when he comes back from a workspace

### Requirement: Opening a private page

The user SHALL open a private page with a click in the list, and with a click on its link in a text or a note of HaoStudy, also with the middle button. It SHALL open at its own address in a new tab. Reloading that tab, and coming back to it until he signs out or has not used it for 30 days, SHALL work. What opens it SHALL open no other page and
nothing of HaoStudy.

#### Scenario: He is signed out

- **WHEN** the user clicks on a link to a private page, and this browser is not signed in
- **THEN** he is asked for the password, and comes to the page after that

#### Scenario: The page is gone

- **WHEN** a link leads to a page that was deleted or has another link by now
- **THEN** HaoStudy says so, and offers the list

#### Scenario: Another page asks for it

- **WHEN** a script of another page at that address, public or private, asks for a private page, puts it into a frame or opens it in a window while this browser can open it
- **THEN** it gets nothing of it

### Requirement: A private page remembers

What the user ticks, chooses and writes in a private page SHALL be there again on every computer, whether the page keeps it itself in `localStorage` or does nothing for that. It SHALL be saved a moment after each change, apart from the HTML, and the HTML SHALL never change by that. Passwords, files and search fields SHALL NOT be remembered. Each page SHALL have
room for 200,000 letters. Nothing of it SHALL be in a page that is public, or in what is downloaded.

#### Scenario: A roadmap from an AI

- **WHEN** the user ticks steps in a page, closes it, and opens it on another computer
- **THEN** the same steps are ticked, and its progress bar shows that

#### Scenario: A longer version

- **WHEN** the HTML is replaced by a version with more steps and other numbers in it
- **THEN** the steps with the same words are still ticked, and the new ones are not

#### Scenario: A page that begins anew each day

- **WHEN** a page keeps itself what is ticked, and shows it as empty, such as a habit tracker on the next day
- **THEN** nothing of the day before is ticked

#### Scenario: The page is reset

- **WHEN** the user presses a button of the page that takes all ticks away
- **THEN** they are gone after the next time it is opened as well

#### Scenario: Two computers

- **WHEN** the user ticks something on two computers on which the page is open
- **THEN** both are kept, and a page that was open before shows both after he comes back to it

#### Scenario: No connection

- **WHEN** a change cannot be saved
- **THEN** the page says so quietly, tries again until it works, and the browser asks before the tab is closed

#### Scenario: Deleting, and making it public

- **WHEN** a private page is deleted
- **THEN** what it remembers is deleted with it
- **AND** when it is made public instead, it comes without all that, and has it again once it is private

### Requirement: The list

`/render` SHALL list all pages behind the password of the app, with title, kind, link, access, size and dates, and among them every concept of Tech and Life that the user has shared. What came last SHALL be first: a page when it was added, a concept when it was shared. It SHALL say how many there are, how many are public and how many private. No concept
that is private SHALL be there.

#### Scenario: A shared concept

- **WHEN** the user shares a concept and goes to Render
- **THEN** it is in the list as a concept, with the workspace that it is in, and as public
- **AND** a click on it opens what others see, and "Open in Tech" or "Open in Life" in its menu the concept itself

#### Scenario: Ending it there

- **WHEN** the user chooses "Stop sharing" in its menu, or "Make private" for several rows
- **THEN** the concept leaves the list, its link leads nowhere, and it stays as it is in its workspace
- **AND** nothing in Render offers to delete it

#### Scenario: Opening a page

- **WHEN** the user clicks on a page
- **THEN** it opens at its own address in a new tab of the browser

#### Scenario: Copying a link

- **WHEN** the user presses "Copy link" in a row, or in the bar for several pages that are selected
- **THEN** their addresses are in the clipboard, one in each line
- **AND** of a private page, the app says that only he can open it, in HaoStudy

#### Scenario: Searching

- **WHEN** the user searches for words of a title or a link, with or without accents
- **THEN** he finds them among those that are shown: all, the public or the private ones

### Requirement: Adding pages

The user SHALL be able to add pages by dropping `.html` files anywhere, with Ctrl+V when HTML is copied, or with "Add page", which takes files and any HTML. They SHALL be private. The title SHALL come from the page, or else from the file, and the link from the name of the file.

#### Scenario: Several files, and one that is no page

- **WHEN** the user drops several files, and one of them is no HTML or empty
- **THEN** the others are added, and the app says which was not, and why

#### Scenario: Something else is copied

- **WHEN** the user presses Ctrl+V, and the text does not begin like a whole page
- **THEN** nothing is added, and the app says why

#### Scenario: Another page has the link

- **WHEN** new HTML would get the link of a page that is there
- **THEN** the user chooses: it takes the place of that page, which keeps its title and link, or it gets a link of its own, or it is not added

#### Scenario: It cannot be sent

- **WHEN** there is no connection, or the server refuses it
- **THEN** it stays above the list as not saved yet, with the reason, and the user can try again
- **AND** the browser asks before the page is closed

### Requirement: Changing and deleting

The user SHALL be able to rename a page, change its link, replace its HTML and delete it. What a private page remembers SHALL stay when its HTML is replaced. In the app, nothing SHALL bring back HTML that was replaced or a page that was deleted, so it SHALL ask before both.

#### Scenario: Another link

- **WHEN** the user changes the link of a page
- **THEN** he sees before what the address will be, and that the one from before stops working
- **AND** a link that another page has is refused

#### Scenario: Two tabs

- **WHEN** a page was changed or deleted in another tab or on another computer
- **THEN** the list shows it when the user comes back to it, and a change of a page that is gone says so

### Requirement: Taking pages along

The user SHALL be able to download one page as its HTML, and all of them in one archive. Adding that archive, or the one of the site from before, SHALL bring them back with their titles, links and dates. They are private then. Shared concepts SHALL NOT be in it.

#### Scenario: A page of the archive is there already

- **WHEN** a page in the archive has the link of one in the list
- **THEN** the user is asked as with a single file

### Requirement: Apart from the notes

Render SHALL be the third tab at the top left, beside Tech and Life, also with G and V and with Ctrl+K. None of its pages SHALL appear in the search, history, trash or backups from the settings of a workspace. What an AI or a program has done with pages SHALL stand in the AI activity of Tech, because Render has none of its own.

#### Scenario: There and back

- **WHEN** the user goes from Tech to Render and back
- **THEN** he is where he was, in both

#### Scenario: An AI or a program with a key

- **WHEN** the user asks it to read, add, rename, replace or delete a page
- **THEN** it can, and a new page is private
- **AND** making a page public or private, and the link of a public page, are refused, whatever else is changed with it
- **AND** HTML is only replaced when it has read what is there

#### Scenario: Taking back what an AI did

- **WHEN** the user chooses "Undo all" for a job that has replaced HTML or deleted a page
- **THEN** both are there again, private when the page was deleted, with what he had ticked on it, however long ago

#### Scenario: Undoing a page that he has used

- **WHEN** the user chooses "Undo all" for a job that has added a page, and he has ticked or written something on it since
- **THEN** the page stays with that, and the app says why

### Requirement: A page cannot reach the notes

A page can run any script. It SHALL NOT be able to read or change anything in HaoStudy, also when the user is signed in with the same browser.

#### Scenario: A page asks HaoStudy for something

- **WHEN** a script in a page sends a request to HaoStudy, and the browser sends the session of the user along
- **THEN** the server refuses it before it does anything, and the page does not hear what it has said
