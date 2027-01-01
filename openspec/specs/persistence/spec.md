# Persistence

## Purpose

Knowledge collected over years must never be lost. This capability covers saving on the server, recovery, several tabs and computers, backups, also those of earlier versions since Tech and Life, and replacing a workspace.

## Requirements

### Requirement: Automatic saving

The app SHALL save every change on the server without an explicit action, SHALL never let the user wait for that, and SHALL show whether everything is saved, also while the sidebar is collapsed. Ctrl+S SHALL save at once.

#### Scenario: Leaving right after typing

- **WHEN** the page is closed immediately after the last keystroke
- **THEN** that keystroke is present on the next start

#### Scenario: Ctrl+S while typing a name

- **WHEN** the user presses Ctrl+S without leaving the field
- **THEN** what was typed so far is stored, and typing goes on
- **AND** the app does not say that everything is saved while that is not true

#### Scenario: The clock was set back

- **WHEN** something is changed or deleted after the clock of the computer was set back
- **THEN** that counts, although what is stored seems to be newer

### Requirement: Recovery from failed saves

The app SHALL keep changes that could not be saved, retry automatically, and restore them after a restart.

#### Scenario: Saving fails

- **WHEN** the server cannot be reached or cannot save
- **THEN** a message states how many changes are affected and offers a retry and a backup, and work continues normally

#### Scenario: No space left while saving fails

- **WHEN** the browser cannot keep a change either
- **THEN** the message asks to leave the page open instead of saying that nothing is lost, and hands over what is not saved as a file
- **AND** the browser asks before it closes the tab, also right after typing, and everything is saved as soon as the server answers

#### Scenario: An answer gets lost

- **WHEN** the server has saved something, but the answer does not arrive
- **THEN** nothing is doubled, brought back or deleted when saving is repeated, also after a restart or many hours without a connection

#### Scenario: One change is not accepted

- **WHEN** the server refuses a single change, for example a text that is too long
- **THEN** everything else is saved, and the user is told what the reason is

#### Scenario: Restart while saving fails

- **WHEN** the app is restarted before the changes could be saved
- **THEN** all of them are shown again and saved as soon as that is possible, including new images, also when the first attempt to start has failed

#### Scenario: Unsaved changes that this version cannot read

- **WHEN** a closed tab has left changes that a newer version has written, or that are damaged
- **THEN** they stay in the browser, and the user is told at every start and can download them

### Requirement: What the app before could not save

Unsaved changes that the app before Tech and Life has left in a browser SHALL be offered as a download, and go only when the user throws them away.

#### Scenario: Opening the new app

- **WHEN** the user opens the app in a browser that has such changes
- **THEN** a message offers to download them, and asks afterwards whether they can be thrown away
- **AND** they are offered again next time until he does that

### Requirement: Several tabs and computers

The app SHALL show changes from one tab in all others at once, and those from other computers when its window gets the focus and at least every minute. It SHALL combine changes that were made at the same time.

#### Scenario: Another computer was used in between

- **WHEN** something is changed on a computer that does not know the latest changes from another one
- **THEN** both are combined, and nothing is overwritten without a trace

#### Scenario: The same field was changed in two places

- **WHEN** two computers change the same title without knowing of each other
- **THEN** the later one counts, and the other one is kept in the history
- **AND** the same is true for two tabs that were closed before they could save

#### Scenario: Deleted without a connection, and edited elsewhere since

- **WHEN** a concept is deleted on a computer without a connection, and edited on another one before that computer is online again
- **THEN** it stays with the edit, and with its results, lines and links
- **AND** nothing that was written on the first computer is taken back

#### Scenario: One deletes what the other one uses

- **WHEN** a topic is deleted on one computer while a concept is added to it on another
- **THEN** the concept stays, without the topic

#### Scenario: Two tabs edit one concept

- **WHEN** one tab renames a concept and another changes its priority
- **THEN** both changes are kept

#### Scenario: Two tabs write into one document

- **WHEN** text is written into the same document in two tabs at the same time
- **THEN** both tabs show the text from both
- **AND** if both changed the same paragraph, both versions of it are kept
- **AND** nothing is repeated, also when saving takes longer than writing

#### Scenario: Two tabs open one drawing

- **WHEN** a drawing is opened while another tab has it open
- **THEN** the second tab says so and does not change it

#### Scenario: A drawing changes elsewhere before he draws

- **WHEN** a drawing is changed on another computer, and this one hears of it while the canvas is still loading or while a text on it is open
- **THEN** the change is on the canvas as soon as it is ready or the text is closed
- **AND** what he has changed meanwhile is kept

#### Scenario: A drawing was changed in two places

- **WHEN** the same thing in a drawing was changed in two places, for example before a crash
- **THEN** both versions are kept, and the user can look at both before deleting one

### Requirement: Nothing is cleaned up on its own

The app SHALL keep the texts and drawings of what was deleted until the user deletes them for good in the trash (see the capability `history`).

#### Scenario: Another tab still has something to save

- **WHEN** the user empties the trash while another tab of this browser has unsaved changes of a text in it
- **THEN** that text is kept

### Requirement: Backup and restore

The app SHALL export each workspace completely into one file that can also be opened without the app, and restore files from this and earlier versions after validating them. It SHALL try to restore every backup before handing it over.

#### Scenario: Of the other workspace

- **WHEN** the user chooses a backup of Tech in Life
- **THEN** nothing is changed, and he is told to go to Tech to restore it

#### Scenario: From before Tech and Life

- **WHEN** the user chooses a backup from before January 2027
- **THEN** nothing is changed, and one sentence says that it cannot be opened any more

#### Scenario: Many images

- **WHEN** the workspace contains more than half a gigabyte of images
- **THEN** the backup is created, and every image is a file of its own in it

#### Scenario: A backup that is of no use

- **WHEN** a backup could not be restored
- **THEN** the user is told why before getting it, and can still download it

#### Scenario: A backup that cannot be created

- **WHEN** creating a backup fails
- **THEN** the user is told why, and the last backup is still shown as the last one

#### Scenario: Unpacked and packed again

- **WHEN** the chosen file is a backup that another program has packed again, or only the file with the records out of it
- **THEN** everything in it is restored, and the user is told beforehand how many images are missing

#### Scenario: An image that cannot be read

- **WHEN** the browser cannot read a stored image any more
- **THEN** the backup contains everything else, and the user is told what is missing

#### Scenario: Settings

- **WHEN** a backup is restored that contains settings
- **THEN** they apply again, on all computers and in both workspaces

#### Scenario: Something does not fit

- **WHEN** a record in the backup is larger than the database can store, or refers to something that does not exist
- **THEN** everything else is restored, and the user is told what was corrected or left out

#### Scenario: Something was stored wrongly

- **WHEN** a single record on the server differs from the backup afterwards
- **THEN** none of it is used, and nothing has changed

#### Scenario: Wrong file

- **WHEN** the chosen file is not a valid backup
- **THEN** nothing is changed and the reason is stated

### Requirement: Reminder of backups

The app SHALL mention in the sidebar when changes in this workspace, Tech or Life, that are older than a week are in no backup.

#### Scenario: A week without a backup

- **WHEN** a week has passed since the first change after the last backup, and the user changes something
- **THEN** the sidebar shows when the last backup was made, until there is a new one
- **AND** a collapsed sidebar shows an icon for it that says the same and opens the same page

### Requirement: Replacing all data is reversible

The app SHALL ask before replacing the workspace with a backup or the example content, and SHALL keep the earlier data until the user deletes it. Before a backup replaces anything, it SHALL show what is in it and when it was changed last, next to the current data, and everything that would be corrected or left out.

#### Scenario: Looking first

- **WHEN** the user chooses a backup
- **THEN** the app compares it with the current data, and says when the current data was changed later
- **AND** nothing has changed until the user confirms

#### Scenario: The same backup a second time

- **WHEN** the chosen backup has been restored before, and the user is working with it or it is under "Earlier data"
- **THEN** the app warns that later changes are not in it, or that the copy can be brought back, and restoring it takes a deliberate choice

#### Scenario: While it is replaced

- **WHEN** the workspace is being replaced
- **THEN** a dialog that cannot be closed shows the progress, and nothing can be changed meanwhile

#### Scenario: Replacing fails

- **WHEN** replacing the workspace fails
- **THEN** the user is told why and that the current data is unchanged, and can go on working with it

#### Scenario: Replacing is interrupted

- **WHEN** a daily limit of the server, a lost connection or a closed page interrupts it, and the user starts the same import again within some days
- **THEN** it goes on with what is missing, and what it finds stored is compared as strictly as everything else
- **AND** at a daily limit, the message says how much is stored already, when the limit ends, and that the same step goes on from there
- **AND** other content, also under the same name, starts a new import

#### Scenario: Bring back

- **WHEN** the workspace was replaced
- **THEN** the earlier data can be brought back in Settings, including changes that were not saved yet
- **AND** the reminder of backups knows that they may be in none

#### Scenario: Replaced several times

- **WHEN** the user restores a wrong file, and then the right one
- **THEN** both earlier states can be brought back, downloaded as a backup, or deleted

#### Scenario: Deleting earlier data

- **WHEN** the user deletes one earlier state, and another one still needs images of it
- **THEN** the other one stays complete

#### Scenario: Another tab is open

- **WHEN** the workspace is replaced while another tab still shows the old data
- **THEN** that tab restarts with the new data, and nothing from the old data gets into the new one

### Requirement: Space that is left

The app SHALL show how much space the database and the files use, and how much there is where Cloudflare limits it.

#### Scenario: Almost full

- **WHEN** four fifths of the space for texts or for files are used
- **THEN** Settings says what happens when it is full: nothing new can be saved, or files cost money

### Requirement: Data is within reach when something is broken

The app SHALL offer to download the current data, including unsaved changes, whenever it cannot start or a page fails. It SHALL say what could not be read.

#### Scenario: A damaged record

- **WHEN** a stored record is damaged so that an unsaved change does not fit to it
- **THEN** the app starts with everything else, and the change is kept

#### Scenario: A page fails

- **WHEN** a page cannot be shown because of an error
- **THEN** the message offers to reload and to download everything

### Requirement: First data

Both workspaces SHALL be there from the beginning, with the folder "Everything", in Tech also "Questions", the ready-made types, and some kinds of line. The app SHALL never add content by itself.

#### Scenario: Restart

- **WHEN** the app is restarted or updated
- **THEN** existing data is never replaced
