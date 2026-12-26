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

### Requirement: Only finished versions open the user's data

The user's data SHALL only be opened by what is committed on the branch `main`, with the libraries that this version names. What else is in the folder of the project SHALL NOT matter, and the start SHALL say so in one line. A new version SHALL count only after it has started once with a copy of the data. With another data folder, the project SHALL be used as it is.

#### Scenario: Somebody is working in the project

- **WHEN** there are uncommitted changes, another branch or half a merge in the project, and the user starts the app
- **THEN** it starts with the finished version, applies no migration of anybody's work, and names what is going on in the project

#### Scenario: The newest version does not work

- **WHEN** building it, one of its migrations or its start fails
- **THEN** the version from before starts, the data is as it was, and the reason is named

#### Scenario: Stopped in the middle, or started twice

- **WHEN** preparing a version is interrupted
- **THEN** the next start begins again, and the data is as it was
- **WHEN** the app is started a second time meanwhile
- **THEN** the second start says so and ends

#### Scenario: A command for the user's data

- **WHEN** somebody restores a backup into the user's data while the project is on another branch
- **THEN** the version in use does it, so that it can open the result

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

#### Scenario: Older ones

- **WHEN** a folder is tidied up after a backup
- **THEN** the last one of each of 7 days, 5 weeks and 12 months stays, and nothing else than backups is deleted

### Requirement: A backup every day

While the app runs, it SHALL make a complete backup on every day on which something has changed, without slowing down the app. The settings SHALL show when and where the last one was made. Nothing SHALL be written into a folder that the user has not chosen.

#### Scenario: Nothing has changed

- **WHEN** a new day begins and nothing has changed since the last backup, which is still there
- **THEN** no backup is made

#### Scenario: A second folder

- **WHEN** the user chooses a second folder, with a path as the Explorer of Windows shows it
- **THEN** it is tried at once with the last backup, and every further one is copied there
- **AND** when that is not possible, the reason is named and the choice from before stays

#### Scenario: A backup fails

- **WHEN** a backup or its copy cannot be made
- **THEN** the sidebar says so, the settings name the reason, and the app tries again within an hour
- **AND** a drive that is missing is not replaced by a folder of its name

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
