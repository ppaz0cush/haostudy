# History

## Purpose

Whatever was written, changed or deleted can be found again and brought back: earlier texts and drawings, earlier values of the other
fields, and a trash for everything that was deleted. And deleting says beforehand what it would take along.

## Requirements

### Requirement: Earlier versions of a text

The app SHALL keep earlier versions of the page of every concept, and show them by date with their author, their size and a preview, from the menu of what it belongs to. A version SHALL be kept about every ten minutes while somebody writes, before somebody else writes, before the first change of each job of a program and then about every ten minutes while it goes on with its own text, and before more than half of a text disappears.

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

### Requirement: Restoring an earlier version

The app SHALL restore an earlier page as a normal change, with its notes, and its drawings as they were at that time. The present text SHALL become a version before, also when it was typed a moment ago, and other tabs and computers SHALL take the restored text over. Nothing SHALL be replaced while the present text cannot be loaded or saved.

#### Scenario: Restore and change one's mind

- **WHEN** the user restores a version
- **THEN** the text from before is a version itself, and Undo brings it back together with the drawings that were replaced

#### Scenario: Something was written since

- **WHEN** somebody has written or drawn on the page after it was restored, and the user chooses Undo
- **THEN** nothing is changed, and a message says why and where the page from before is

#### Scenario: A drawing of that time is not there

- **WHEN** a drawing was not kept as it was at that time, or was deleted for good
- **THEN** the preview says so in one sentence, with the date of the drawing that it shows instead

#### Scenario: Something was typed just before

- **WHEN** the user types, opens the version history at once and restores a version
- **THEN** what was typed is a version

### Requirement: Earlier versions of a drawing

The app SHALL also show and restore earlier versions of a single drawing. A drawing SHALL not be restored while it is open for drawing.

#### Scenario: Several drawings

- **WHEN** a text contains several drawings
- **THEN** each has its own versions, and a click on a drawing in an earlier text shows those of that drawing

#### Scenario: The picture comes later

- **WHEN** a browser has made the picture of a drawing that an AI has brought back
- **THEN** that is no version of its own, and the AI stays the author

### Requirement: Earlier values of the other fields

The app SHALL show what the name, type, topics, status, priority, "Missed", dates and the own fields of a concept were before, when they were changed and by whom, and SHALL restore a single value.

#### Scenario: Overruled by another computer

- **WHEN** two computers change the same field without knowing of each other
- **THEN** one value counts, and the other one is listed as overruled and can be restored

#### Scenario: Something it refers to is gone

- **WHEN** the user restores topics of which one was deleted since
- **THEN** the others are restored, and the app says which kind of thing is missing

### Requirement: Deleting a concept with a drawing

When a drawing on the page of a concept leads to other concepts, deleting it SHALL ask which of them go along. What is only used there SHALL be chosen, and what is used elsewhere SHALL not, with the reason.

#### Scenario: Only used there

- **WHEN** the user deletes a concept with a graph of ten concepts, of which seven appear nowhere else
- **THEN** these seven are chosen, each of the others says where it is used, and he can change every choice
- **AND** it says of each whether something is written on its page

#### Scenario: Deeper

- **WHEN** one of them has a graph of its own
- **THEN** what is only used in that one is in the list as well

#### Scenario: One step

- **WHEN** the user deletes them
- **THEN** it is one entry in the trash, and one Ctrl+Z brings all of it back

### Requirement: Trash

The app SHALL list everything that was deleted, latest first, until the user deletes it for good: concepts, topics, lines and their kinds, fields and choices, folders and table views. What was deleted in one step SHALL be one entry that says what it was, what belonged to it, when it was deleted and by whom. The trash SHALL be reachable from the sidebar, commands, settings, and the address of something deleted. Messages about deleted knowledge SHALL mention it.

#### Scenario: A concept with its lines

- **WHEN** a concept with 14 lines was deleted
- **THEN** the trash has one entry for all of it

#### Scenario: Deleted before it was saved

- **WHEN** something was written or changed without a connection and deleted before it could be saved
- **THEN** the trash has it with the last words that were written

#### Scenario: Removed from a drawing

- **WHEN** a node that points to a concept is deleted in a drawing
- **THEN** the trash has no entry, because the concept still exists

#### Scenario: Thousands of entries

- **WHEN** the trash contains thousands of entries
- **THEN** the latest hundred are shown at once, and more on request

### Requirement: Restoring from the trash

The app SHALL restore everything that was deleted in the same step, with the same addresses, lines, results, pages and links, as far as it fits to what has changed since. The rules SHALL be those of Undo. It SHALL say what could not be restored, and that SHALL stay in the trash.

#### Scenario: Restore in another order

- **WHEN** a line comes back without one of its concepts, because that is in the trash as well
- **THEN** the app says so, and restoring the line again after the concept brings it back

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
- **THEN** the concept and its lines return, and its page is empty
- **AND** where Undo puts a drawing back that was deleted for good, the text says that it is no longer stored

### Requirement: Nothing hides

The app SHALL list texts and drawings that belong to no concept in the trash, once they are older than an hour, and give them a place again on request.

#### Scenario: Give a text a place

- **WHEN** the user restores a text without an owner
- **THEN** it becomes the text of a new concept, or of the one that it belonged to when that has none
