# Tools

## Purpose

What he has written is on the website. This capability covers what agents need beside it: showing him a version before it is published, looking into the data, and backups that need neither the app nor its hosting company.

## Requirements

### Requirement: Showing a version

One command SHALL build the app as for the website and serve it on this computer with the data in a folder that is named. It SHALL NOT use any data that was not named.

#### Scenario: A version that stays as it is

- **WHEN** the folder with the built app exists already
- **THEN** exactly that app is served, whatever has happened to the code since

#### Scenario: Started again

- **WHEN** the app was stopped and is started with the same folder of data
- **THEN** everything is there
- **AND** a second start at the same time is refused

#### Scenario: Data that does not fit

- **WHEN** the data was written by another version that stores something else
- **THEN** the start says so and changes nothing

### Requirement: Looking changes nothing

The tools SHALL report the state of the data, damage, missing and unused content without changing anything, also while the app is in use. They SHALL answer in words for people and as JSON for programs, and SHALL have an exit code that tells whether something is wrong.

#### Scenario: Something is damaged

- **WHEN** a file is missing, a reference leads nowhere or a record is not valid
- **THEN** `integrity` names it, with the workspace that it is in, and repairs nothing

#### Scenario: Two databases

- **WHEN** two databases or backups are compared
- **THEN** every row, value, order and file that is different is named

### Requirement: Backups that need nothing else

The tools SHALL write everything into one archive: for this app, as SQL, and as pages that open without a connection, for both workspaces. It SHALL contain the history and the original files, and SHALL NOT contain the password, keys or signed-in browsers.

#### Scenario: While the user is writing

- **WHEN** a backup is made while the app is in use
- **THEN** it contains one consistent state, and the app is not disturbed

#### Scenario: A backup that is not good

- **WHEN** an archive cannot be restored completely
- **THEN** its name and the exit code say so, and the file is kept

#### Scenario: In the app

- **WHEN** the user chooses such an archive in the settings of Tech or of Life
- **THEN** the present data of that workspace is restored from it

#### Scenario: From before Tech and Life

- **WHEN** somebody opens a backup from before January 2027
- **THEN** one sentence says that it cannot be opened any more, and nothing is changed

### Requirement: Restoring loses nothing

Restoring SHALL compare everything with the backup before it is there, and SHALL never touch a folder that has data.

#### Scenario: Into a new folder

- **WHEN** a backup is restored into a new folder
- **THEN** all content, the history, the order and the files are the same as in the backup
- **AND** the app asks for a new password

#### Scenario: Interrupted

- **WHEN** restoring fails or is interrupted
- **THEN** the folder has no data, and the app never starts with a part of it

### Requirement: A new database for the website

One command SHALL prepare an empty database for a version that cannot use the one in use. It SHALL take over exactly the password and the pages of Render, compare them, and change nothing in the one in use.

#### Scenario: Run again

- **WHEN** the command was stopped, or is run again before publishing
- **THEN** it goes on, and says whether both are the same

#### Scenario: A release fails after the change

- **WHEN** the new version is published and does not work as it should
- **THEN** the release says that the version before works with the old database, before it names the way back
