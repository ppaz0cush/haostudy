# Persistence

## Purpose

Knowledge collected over years must never be lost. This capability covers saving on the server, recovery, several tabs and computers, backups, replacing the workspace, and taking over data from earlier versions.

## Requirements

### Requirement: Automatic saving

The app SHALL save every change on the server without an explicit action, SHALL never let the user wait for that, and SHALL show whether everything is saved. Ctrl+S SHALL save at once.

#### Scenario: Leaving right after typing

- **WHEN** the page is closed immediately after the last keystroke
- **THEN** that keystroke is present on the next start

#### Scenario: The clock was set back

- **WHEN** something is changed or deleted after the clock of the computer was set back
- **THEN** that counts, although what is stored seems to be newer

### Requirement: Recovery from failed saves

The app SHALL keep changes that could not be saved, retry automatically, and restore them after a restart.

#### Scenario: Saving fails

- **WHEN** the server cannot be reached or cannot save
- **THEN** a message states how many changes are affected and offers a retry and a backup, and work continues normally

#### Scenario: An answer gets lost

- **WHEN** the server has saved something, but the answer does not arrive
- **THEN** nothing is doubled, brought back or deleted when saving is repeated, also after a restart

#### Scenario: One change is not accepted

- **WHEN** the server refuses a single change, for example a text that is too long
- **THEN** everything else is saved, and the user is told what the reason is

#### Scenario: Restart while saving fails

- **WHEN** the app is restarted before the changes could be saved
- **THEN** all of them are shown again and saved as soon as that is possible, including new images

### Requirement: Several tabs and computers

The app SHALL show changes from one tab in all others at once, and those from other computers when its window gets the focus and at least every minute. It SHALL combine changes that were made at the same time.

#### Scenario: Another computer was used in between

- **WHEN** something is changed on a computer that does not know the latest changes from another one
- **THEN** both are combined, and nothing is overwritten without a trace

#### Scenario: The same field was changed in two places

- **WHEN** two computers change the same title without knowing of each other
- **THEN** the later one counts, and the other one is kept in the history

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

#### Scenario: A drawing was changed in two places

- **WHEN** two versions of a drawing exist, for example after a crash
- **THEN** both are kept, and the user can look at both before deleting one

### Requirement: Cleaning up is safe

The app SHALL delete unused documents, drawings and files only on request, and only while nothing can bring back their owners.

#### Scenario: Another tab is open

- **WHEN** the user asks to clean up while another tab is open
- **THEN** nothing is deleted and the app asks to close the other tabs

### Requirement: Backup and restore

The app SHALL export the complete workspace into one file that can also be opened without the app, and restore files from this and earlier versions after validating them. It SHALL try to restore every backup before handing it over.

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
- **THEN** they apply again, on all computers
- **AND** the settings stay as they are when it is of an earlier version, which contains none

#### Scenario: Wrong file

- **WHEN** the chosen file is not a valid backup
- **THEN** nothing is changed and the reason is stated

### Requirement: Reminder of backups

The app SHALL mention in the sidebar when changes that are older than a week are in no backup.

#### Scenario: A week without a backup

- **WHEN** a week has passed since the first change after the last backup, and the user changes something
- **THEN** the sidebar shows when the last backup was made, until there is a new one

### Requirement: Replacing all data is reversible

The app SHALL ask before replacing the workspace with a backup, the demo content or an empty one, and SHALL keep the earlier data until the user deletes it.

#### Scenario: Bring back

- **WHEN** the workspace was replaced
- **THEN** the earlier data can be brought back in Settings, including changes that were not saved yet

#### Scenario: Replaced several times

- **WHEN** the user restores a wrong file, and then the right one
- **THEN** both earlier states can be brought back, downloaded as a backup, or deleted

#### Scenario: Deleting earlier data

- **WHEN** the user deletes one earlier state, and another one still needs images of it
- **THEN** the other one stays complete

#### Scenario: Another tab is open

- **WHEN** the workspace is replaced while another tab still shows the old data
- **THEN** that tab restarts with the new data, and nothing from the old data gets into the new one

### Requirement: Data from versions without a server

The app SHALL offer to copy what versions until December 2026 have stored in the browser, SHALL check the copy before it is used, and SHALL never change or delete the original.

#### Scenario: Taking it over

- **WHEN** the server has no data yet and the browser has some
- **THEN** the app says what it has found, and copies it on request, including what had not been saved before

#### Scenario: Something does not fit

- **WHEN** a record is damaged or refers to something that does not exist
- **THEN** everything else is copied, and the user is told what was corrected or left out

#### Scenario: The copy is not complete

- **WHEN** a single record on the server differs from the original
- **THEN** the copy is not used, and nothing has changed

### Requirement: Data is within reach when something is broken

The app SHALL offer to download the current data, including unsaved changes, whenever it cannot start or a page fails. It SHALL say what could not be read.

#### Scenario: A damaged record

- **WHEN** a stored record is damaged so that an unsaved change does not fit to it
- **THEN** the app starts with everything else, and the change is kept

#### Scenario: A page fails

- **WHEN** a page cannot be shown because of an error
- **THEN** the message offers to reload and to download everything

### Requirement: First data

The app SHALL ask where the first data comes from: the browser, a backup, nothing, or realistic demo content. It SHALL replace existing data only on request.

#### Scenario: Restart

- **WHEN** the app is restarted or updated
- **THEN** existing data is never replaced
