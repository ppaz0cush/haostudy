# Account

## Purpose

The knowledge belongs to one person. Only somebody who knows the password, or has a key that the owner created, can read or change it.

## Requirements

### Requirement: Password

The app SHALL ask for a password before it shows anything, SHALL never send the password itself, and SHALL work with password managers.

#### Scenario: First start on the own computer

- **WHEN** a local server has no password yet
- **THEN** the app asks for one of at least twelve characters, and signs in with it

#### Scenario: First start in production

- **WHEN** a server on the internet has no password yet
- **THEN** nobody can choose one in the browser

#### Scenario: Wrong password

- **WHEN** the password is wrong
- **THEN** the app says so, and after several attempts the server refuses more for a while

### Requirement: Staying signed in

The app SHALL keep a browser signed in while it is used regularly.

#### Scenario: The session ends while the user is writing

- **WHEN** saving fails because the session has ended
- **THEN** the app asks for the password without leaving the page, and saves everything afterwards

### Requirement: Updates of the app

The app SHALL notice that the server has a newer version than the open page.

#### Scenario: An old page wants to save

- **WHEN** a page from before an update wants to save
- **THEN** the server refuses it, the app asks to reload, and what was written is still there afterwards

### Requirement: Private by default

The server SHALL refuse every request for data or files without a session or a key.

#### Scenario: The address of an image

- **WHEN** somebody who is not signed in opens the address of an image
- **THEN** the server refuses it

### Requirement: Closed to other websites

No other website SHALL be able to show the app or read from it, and the app SHALL ask no other server for anything, except for
images, videos and audio that the user has linked or pasted.

#### Scenario: Another page embeds the app

- **WHEN** another website shows the app inside of its own page
- **THEN** the browser refuses it

#### Scenario: A stored file contains a script

- **WHEN** the user opens a stored image or file in a tab of its own, and it contains a script
- **THEN** the script has no access to the app or its data

#### Scenario: Search engines

- **WHEN** a search engine finds the address of the app
- **THEN** it is told not to list it

### Requirement: Only on the own computer or encrypted

A server SHALL answer only on the computer that it runs on, unless it was built for the internet, and then only over https.

#### Scenario: A local server becomes reachable for others

- **WHEN** somebody reaches a local server under another address than the one of the own computer
- **THEN** it refuses every request for data
