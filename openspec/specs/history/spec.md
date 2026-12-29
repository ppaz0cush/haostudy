# History

## Purpose

Whatever was written, changed or deleted can be found again and brought back: earlier texts and drawings, earlier values of the other
fields, and a trash for everything that was deleted.

## Requirements

### Requirement: Earlier versions of a text

The app SHALL keep earlier versions of the text of every concept, question, attempt and template, and show them by date with their author, their size and a preview, from the menu of what it belongs to. A version SHALL be kept about every ten minutes while somebody writes, before somebody else writes, before the first change of each job of a program and then about every ten minutes while it goes on with its own text, and before more than half of a text disappears.

#### Scenario: Look at an earlier version

- **WHEN** the user opens "Version history…" of a concept and chooses a version
- **THEN** the text is shown as it was, with who wrote it, for example "Firefox on Windows" or the name of a key

#### Scenario: A program changes a text several times

- **WHEN** a program changes three paragraphs for one request of the user, with three requests within a second
- **THEN** the text before the first of them is a version, and the one after the last is one as soon as somebody else writes

### Requirement: Fewer versions with age

Two days after a version was replaced, the app SHALL keep the text as it was at the end of each day on which somebody has written, and after two months as it was at the end of each month, one from each author.

#### Scenario: Going on with a finished text

- **WHEN** the user finishes a text, and days later works on it for an hour
- **THEN** the finished text is still a version, and of that hour only the last one

#### Scenario: A program goes on with the text of the user

- **WHEN** a program changes a text several times on the day on which the user has written it
- **THEN** what the user had written last is still a version

### Requirement: Versions of an answer

The app SHALL treat the answer of a question like the text of a concept.

#### Scenario: The answer of a question

- **WHEN** the user opens "Version history…" of a question
- **THEN** its answer is shown, because opening it counts as asking for it

### Requirement: Restoring an earlier version

The app SHALL restore an earlier text as a normal change. The present text SHALL become a version before, also when it was typed a moment ago, and other tabs and computers SHALL take the restored text over. Nothing SHALL be replaced while the present text cannot be loaded or saved.

#### Scenario: Restore and change one's mind

- **WHEN** the user restores a version
- **THEN** the text from before is a version itself, and Undo brings it back

#### Scenario: Something was typed just before

- **WHEN** the user types, opens the version history at once and restores a version
- **THEN** what was typed is a version

### Requirement: Earlier versions of a drawing

The app SHALL show and restore earlier versions of the drawings in a text, and of a board that is a drawing, in the same way. A drawing SHALL not be restored while it is open for drawing.

#### Scenario: Several drawings

- **WHEN** a text contains several drawings
- **THEN** each has its own versions, and a click on a drawing in an earlier text shows those of that drawing

#### Scenario: The picture comes later

- **WHEN** a browser has made the picture of what an AI has drawn
- **THEN** that is no version of its own, and the AI stays the author

### Requirement: Earlier values of the other fields

The app SHALL show what the title, description, note, status, priority, confidence, topics, related knowledge, references and dates of a concept or question were before, when they were changed and by whom, and SHALL restore a single value.

#### Scenario: Overruled by another computer

- **WHEN** two computers change the same field without knowing of each other
- **THEN** one value counts, and the other one is listed as overruled and can be restored

#### Scenario: Something it refers to is gone

- **WHEN** the user restores topics of which one was deleted since
- **THEN** the others are restored, and the app says which kind of thing is missing

### Requirement: Trash

The app SHALL list everything that was deleted, latest first, until the user deletes it for good: concepts, questions, boards, topics, pages, connections, kinds of connection, attempts, views and templates. What was deleted in one step SHALL be one entry that says what it was, what belonged to it, when it was deleted and by whom. The trash SHALL be reachable from the sidebar, the commands, the settings, and the address of something that was deleted. Every message about a deletion of knowledge SHALL mention it.

#### Scenario: A concept with its connections

- **WHEN** a concept with 14 connections and places on three boards was deleted
- **THEN** the trash has one entry for all of it

#### Scenario: Deleted before it was saved

- **WHEN** something was written or changed without a connection and deleted before it could be saved
- **THEN** the trash has it with the last words that were written

#### Scenario: Removed from a board

- **WHEN** a concept is only removed from a board
- **THEN** the trash has no entry, because the concept still exists

#### Scenario: Thousands of entries

- **WHEN** the trash contains thousands of entries
- **THEN** the latest hundred are shown at once, and more on request

### Requirement: Restoring from the trash

The app SHALL restore everything that was deleted in the same step, with the same addresses, connections, positions, reviews, texts and links, as far as it fits to what has changed since. The rules SHALL be those of Undo. It SHALL say what could not be restored, and that SHALL stay in the trash.

#### Scenario: The board is deleted, too

- **WHEN** a concept is restored while one of its boards is in the trash
- **THEN** everything else is restored, the app says that one place on a board is still in the trash, and restoring the entry again after the board brings it back

#### Scenario: Restore in another order

- **WHEN** a question comes back without a link, because the concept is in the trash as well, and the user takes that back
- **THEN** the question is in the trash with all of its links, and has them when it is restored after the concept

#### Scenario: Restored elsewhere

- **WHEN** an entry was restored or deleted for good on another computer in the meantime
- **THEN** the app says so and changes nothing

### Requirement: Deleting for good

The app SHALL delete something for good only on request and after asking: one entry, or the whole trash as the user has seen it, with the texts, drawings and versions that belong to nothing else. It SHALL never delete what still exists, what waits to be saved in this browser, what was deleted after the list was shown, or a file.

#### Scenario: Something was deleted in the meantime

- **WHEN** another computer deletes something while the user is asked whether to empty the trash
- **THEN** it stays in the trash

#### Scenario: Undo in another tab

- **WHEN** a concept is brought back with Undo in one tab after the trash was emptied in another one
- **THEN** the concept, its connections and its places return, and its text is empty
- **AND** where Undo puts a drawing back that was deleted for good, the text says that it is no longer stored

### Requirement: Nothing hides

The app SHALL list texts and drawings that belong to no concept and no question in the trash, once they are older than an hour, and give them a place again on request.

#### Scenario: Give a text a place

- **WHEN** the user restores a text without an owner
- **THEN** it becomes the text of a new concept, or of the one that it belonged to when that has none
