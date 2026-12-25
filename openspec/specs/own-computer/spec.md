# The app on one's own computer

## Purpose

The app runs on the user's computer for years, through updates, moves and accidents. This capability covers starting it, protecting the data around that, and backups that need neither the app nor its hosting company.

## Requirements

### Requirement: Starting

`npm start` SHALL be all that is needed to use the app after an installation or an update. It SHALL keep the data outside of the project, and SHALL do no harm when the app is running already.

#### Scenario: The next day

- **WHEN** the app was stopped and is started again
- **THEN** everything is there

#### Scenario: Started twice

- **WHEN** the app is started while it is running
- **THEN** the second start names its address and ends, and the first one keeps running

#### Scenario: From Windows

- **WHEN** the app is installed in WSL and the user opens the shortcut in Windows
- **THEN** the app starts and opens in the browser, and closing the window stops it

### Requirement: Safe updates

The app SHALL copy the database before an update changes it, and SHALL keep the copies of the last five updates.

#### Scenario: An update changes the database

- **WHEN** a new version with a migration is started
- **THEN** a copy is made first, and `restore` can bring it back

#### Scenario: The new version cannot be built

- **WHEN** building fails
- **THEN** the data is unchanged

### Requirement: Never an empty app by mistake

The app SHALL refuse to start when it would show less than there is, and SHALL say what to do.

#### Scenario: Another database would be used

- **WHEN** there is data, but the configuration leads to an empty database
- **THEN** the app does not start, names both files and changes nothing

#### Scenario: A newer or damaged database

- **WHEN** the database was written by a newer version, or is damaged
- **THEN** the app does not start and changes nothing

#### Scenario: A database that this version cannot work with

- **WHEN** a table is not as the migrations of this version make it
- **THEN** the app does not start, names the table and changes no data, and `health` reports the same

### Requirement: Looking changes nothing

The tools SHALL report the state of the data, damage, missing and unused content without changing anything, also while the app is running. They SHALL answer in words for people and as JSON for programs, and SHALL have an exit code that tells whether something is wrong.

#### Scenario: Something is damaged

- **WHEN** a file is missing, a reference leads nowhere or a record is not valid
- **THEN** `integrity` names it and repairs nothing

#### Scenario: Two databases

- **WHEN** two databases or backups are compared
- **THEN** every row, value, order and file that is different is named

### Requirement: Deleting files that nothing uses

The app never deletes files. A command SHALL delete those that nothing has used for more than 30 days, after listing them and asking. Texts, drawings, their earlier versions, the trash, data that was put aside and the copies from before an update SHALL count as use. When an earlier version shows a file that cannot be identified, the command SHALL delete nothing.

#### Scenario: An image was taken out of a text

- **WHEN** no earlier version of the text shows the image any more, and the command runs
- **THEN** it notes the image and deletes nothing
- **WHEN** it runs again after more than 30 days, and still nothing uses the image
- **THEN** it lists the image and deletes it after a yes

### Requirement: Backups that need nothing else

The tools SHALL write everything into one archive: for this app, as SQL, and as pages that open without a connection. It SHALL contain the history and the original files, and SHALL NOT contain the password, keys or signed-in browsers.

#### Scenario: While the user is writing

- **WHEN** a backup is made while the app is running
- **THEN** it contains one consistent state, and the app is not disturbed

#### Scenario: A backup that is not good

- **WHEN** an archive cannot be restored completely
- **THEN** its name and the exit code say so, and the file is kept

#### Scenario: Automatic copies

- **WHEN** a folder is tidied up after a backup
- **THEN** the last one of each of 7 days, 5 weeks and 12 months stays, and nothing else than backups is deleted

### Requirement: Restoring loses nothing

Restoring SHALL compare everything with the backup before using it, and SHALL keep what was there before.

#### Scenario: On a new computer

- **WHEN** a backup is restored into an empty folder
- **THEN** all content, the history, the order and the files are the same as in the backup
- **AND** the app asks for a new password

#### Scenario: Over existing data

- **WHEN** a backup is restored where there is data
- **THEN** that data is moved to a folder of its own, and the password and the keys stay

#### Scenario: Interrupted

- **WHEN** restoring fails or is interrupted
- **THEN** the data from before is still there, and the app never starts with a part of it

### Requirement: Getting in again

The user SHALL be able to set a new password on the computer that has the data, without the old one and without losing anything.

#### Scenario: Password forgotten

- **WHEN** a new password is set while the app is stopped
- **THEN** all browsers have to sign in again, and keys of programs stay valid
