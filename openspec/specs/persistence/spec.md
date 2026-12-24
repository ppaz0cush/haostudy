# Persistence

## Purpose

Knowledge collected over years must never be lost. This capability covers saving, recovery, several tabs, backups and replacing the workspace.

## Requirements

### Requirement: Automatic saving

The app SHALL save every change without an explicit action and SHALL show whether everything is saved.

#### Scenario: Leaving right after typing

- **WHEN** the page is closed immediately after the last keystroke
- **THEN** that keystroke is present on the next start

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

The app SHALL export the complete workspace into one file and restore files from this and earlier versions after validating them.

#### Scenario: Wrong file

- **WHEN** the chosen file is not a valid backup
- **THEN** nothing is changed and the reason is stated

### Requirement: Replacing all data is reversible

The app SHALL ask before replacing the workspace with a backup, the demo content or an empty one, and SHALL keep the previous data.

#### Scenario: Bring back

- **WHEN** the workspace was replaced
- **THEN** the previous data can be brought back in Settings, including changes that were not saved yet

#### Scenario: Another tab is open

- **WHEN** the workspace is replaced while another tab still shows the old data
- **THEN** that tab restarts with the new data, and nothing from the old data gets into the new one

### Requirement: Demo content

The app SHALL start with realistic demo content on first use and SHALL regenerate it only on request.

#### Scenario: Restart

- **WHEN** the app is restarted or updated
- **THEN** existing data is never replaced by demo content
