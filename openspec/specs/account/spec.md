# Account

## Purpose

The knowledge belongs to one person. Only somebody who knows the password can read or change it, and those whom the owner has let in: AIs and programs with a key.

## Requirements

### Requirement: Password

The app SHALL ask for a password before it shows anything, SHALL never send the password itself, and SHALL work with password managers.

#### Scenario: First start on the own computer

- **WHEN** a local server has no password yet
- **THEN** the app asks for one of at least nine characters, and signs in with it

#### Scenario: First start in production

- **WHEN** a server on the internet has no password yet
- **THEN** nobody can choose one in the browser

#### Scenario: Wrong password

- **WHEN** the password is wrong
- **THEN** the app says so, and after several attempts the server refuses more for a while

#### Scenario: Somebody else tries passwords

- **WHEN** the server refuses all attempts because there were too many wrong ones from elsewhere
- **THEN** a browser in which the user has signed in before still accepts the right password

#### Scenario: Changing the password

- **WHEN** the user enters the current and a new password in the settings
- **THEN** the new one applies at once, all other browsers are signed out, and AIs and keys stay connected, which the app says

### Requirement: Staying signed in

The app SHALL keep a browser signed in while it is used regularly.

#### Scenario: The session ends while the user is writing

- **WHEN** saving fails because the session has ended
- **THEN** the app asks for the password without leaving the page, and saves everything afterwards

### Requirement: Overview of who has access

The settings SHALL list every signed-in browser, and in one other list all AIs and keys, with their name, what they may do, their last use and since when they have access. They SHALL let the user end each of them.

#### Scenario: A browser that the user does not recognize

- **WHEN** the user signs out another browser from the list
- **THEN** that browser needs the password for its next request, and what it had not saved yet stays in it until then

#### Scenario: Two with the same name

- **WHEN** the user has connected the same AI twice
- **THEN** he can tell them apart by their last use and by when they were connected

#### Scenario: Changing what one may do

- **WHEN** the user chooses "Read only" or "Read and write" for an AI or a key
- **THEN** it counts from its next request, and the list never shows anything else than what the server has, also after a failure or a change in another tab

#### Scenario: The list cannot be loaded

- **WHEN** there is no connection
- **THEN** the list is not shown instead of an old one, and the address for AIs still is

#### Scenario: Signing out

- **WHEN** the user signs out of the browser in use
- **THEN** whoever uses this browser next finds neither texts nor images in it

#### Scenario: Signing out while something is not saved

- **WHEN** the user signs out of the browser in use, and the server does not have all changes
- **THEN** the app explains it and stays signed in, because the changes would only be in a browser that the user may not come back to

### Requirement: Keys for programs

The user SHALL be able to give programs access that cannot open the page for signing in, with one key for each. A key works for the API and at the address for AIs.

#### Scenario: Creating a key

- **WHEN** the user names a program and enters the password
- **THEN** the key may only read, unless the user has chosen "Read and write"
- **AND** the app shows it exactly once and offers to copy it

#### Scenario: Somebody else at an open browser

- **WHEN** somebody who does not know the password wants to create a key
- **THEN** the server refuses it

#### Scenario: Taking a key back

- **WHEN** the user deletes a key and confirms it
- **THEN** the server refuses the next request with it, and what the program has written stays

### Requirement: Updates of the app

The app SHALL notice that the server has a newer version than the open page.

#### Scenario: An old page wants to save

- **WHEN** a page from before an update wants to save
- **THEN** the server refuses it, the app asks to reload, and what was written is still there afterwards

#### Scenario: An old page needs another part of the app

- **WHEN** a page from before an update needs a part of the app that is not on the server any more
- **THEN** the app asks to reload
- **AND** it does not ask when only the connection is missing, because a reload would then take away the page

#### Scenario: Opened in the middle of an update

- **WHEN** the user opens the app while a new version is being published, and its files are not there yet
- **THEN** the page says that the app could not be loaded, and tries again on its own until it works
- **AND** it does not do that when only a script fails that is not from the app, such as one that Cloudflare has added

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

- **WHEN** the user opens a stored image, a picture of a drawing or a file in a tab of its own, and it contains a script
- **THEN** the script has no access to the app or its data

#### Scenario: Another server on the same computer

- **WHEN** the user opens a page of another local server while HaoStudy runs on the same computer
- **THEN** what the browser sends to that server is not enough to use HaoStudy

#### Scenario: A page at a neighboring address

- **WHEN** a page at another address asks HaoStudy for something, and the browser sends the session along because both addresses belong together, as those of the app and of [Render](../render/spec.md) do
- **THEN** the server refuses it before it does anything

#### Scenario: Search engines

- **WHEN** a search engine finds the address of the app
- **THEN** it is told not to list it

### Requirement: Only on the own computer or encrypted

A server SHALL answer only on the computer that it runs on, unless it was built for the internet, and then only over https.

#### Scenario: A local server becomes reachable for others

- **WHEN** somebody reaches a local server under another address than the one of the own computer
- **THEN** it refuses every request for data
