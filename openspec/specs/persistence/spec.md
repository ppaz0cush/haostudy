# Persistence

## Purpose

Knowledge collected over years must never be lost. This capability covers saving, recovery, several tabs, backups, replacing the workspace, and updates of the app.

## Requirements

### Requirement: Automatic saving

The app SHALL save every change without an explicit action and SHALL show whether everything is saved.

#### Scenario: Leaving right after typing

- **WHEN** the page is closed immediately after the last keystroke
- **THEN** that keystroke is present on the next start

#### Scenario: The clock was set back

- **WHEN** something is changed or deleted after the clock of the computer was set back
- **THEN** that counts, although what is stored seems to be newer

### Requirement: Recovery from failed saves

The app SHALL keep changes that could not be saved, retry automatically, and restore them after a restart.

#### Scenario: Storage fails

- **WHEN** saving fails
- **THEN** a message states how many changes are affected and offers a retry and a backup, and work continues normally

#### Scenario: Restart while saving fails

- **WHEN** the app is restarted before the changes could be saved
- **THEN** all of them are shown again and saved as soon as that is possible

### Requirement: Several tabs

The app SHALL show changes from one tab in all others and SHALL combine changes that were made at the same time.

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

#### Scenario: Files of earlier data

- **WHEN** only data that was put aside before an update still needs a file
- **THEN** the file is not deleted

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

#### Scenario: Wrong file

- **WHEN** the chosen file is not a valid backup
- **THEN** nothing is changed and the reason is stated

### Requirement: Reminder of backups

The app SHALL mention in the sidebar when changes that are older than a week are in no backup, and SHALL show whether the browser protects the data from automatic deletion.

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

### Requirement: Updates are reversible

The app SHALL copy all data before an update changes how it is stored, and SHALL not open data that a newer version has changed.

#### Scenario: After an update

- **WHEN** a new version has changed how the data is stored
- **THEN** the data from before can be brought back or downloaded in Settings

#### Scenario: The update fails

- **WHEN** the data cannot be brought into its new form
- **THEN** nothing is changed, and the user is told why and can download everything

#### Scenario: Going back to an older version

- **WHEN** the data was last used with a newer version
- **THEN** it is not opened, and the user is told to start the newer version and can download everything

#### Scenario: Another tab keeps the data

- **WHEN** an update has to wait for another tab
- **THEN** the user is asked to close the other tabs, and the app goes on by itself afterwards

### Requirement: Data is within reach when something is broken

The app SHALL offer to download the current data, including unsaved changes, whenever it cannot start or a page fails. It SHALL say what could not be read, and that earlier data stays in the browser.

#### Scenario: A damaged record

- **WHEN** a stored record is damaged so that an unsaved change does not fit to it
- **THEN** the app starts with everything else, and the change is kept

#### Scenario: A page fails

- **WHEN** a page cannot be shown because of an error
- **THEN** the message offers to reload and to download everything

### Requirement: Demo content

The app SHALL start with realistic demo content on first use and SHALL regenerate it only on request.

#### Scenario: Restart

- **WHEN** the app is restarted or updated
- **THEN** existing data is never replaced by demo content
