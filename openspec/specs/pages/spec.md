# Pages

## Purpose

Knowledge, Questions and Boards grow for years. Pages in them keep together what belongs together for the user, such as everything for one interview.
They are places: the user puts things there by hand. Topics say what something is about.

## Requirements

### Requirement: Pages in the main pages

The app SHALL let the user put pages into Knowledge, Questions and Boards, and into the list of the [Wiki](../wiki/spec.md), and pages into these, which makes three levels with the main page itself. The sidebar shows them as a tree that can be folded. Each page has an address, a table of what was put on it by hand, and saved views and remembered filters of its own.

#### Scenario: New page

- **WHEN** the user presses + next to a main page or next to a page of the first level, types a name and presses Enter
- **THEN** the page is created there and opened
- **AND** nothing is created without a name or after Escape, and pages of the second level offer no +

#### Scenario: The same name twice

- **WHEN** there is a page "Java" in Knowledge and another one in Questions
- **THEN** they have nothing to do with each other: renaming, filling or deleting one does not change the other

#### Scenario: What is on a page

- **WHEN** the user creates a concept, a question or a board on a page, also with C or Q
- **THEN** it is on this page and on the main page
- **AND** choosing an existing concept there adds it to the page, and it stays on its other ones
- **AND** a page does not show what is only on a page in it

#### Scenario: Putting something on pages

- **WHEN** the user presses A on a row, or chooses "Add to page" for several, and picks a page or types a new name
- **THEN** they are on that page, and the column "Pages" says so, which is there as soon as the main page has pages, as do the side panel and the head of a board

#### Scenario: Practicing a page

- **WHEN** the user chooses "Practice these" on a page in Questions
- **THEN** the session has the questions that the page shows, in that order, and the name of the page

#### Scenario: Finding what is on no page

- **WHEN** the user groups a table by page
- **THEN** what is on no page is in a group of its own

#### Scenario: Taking something off a page

- **WHEN** the user removes something from a page
- **THEN** it stays on the main page and on its other pages, and the message offers Undo

#### Scenario: Moving

- **WHEN** the user moves a page up, down, into another one or back to the main page
- **THEN** its address, what is on it and its views stay the same
- **AND** a page that has others in it cannot be moved into another one

#### Scenario: Deleting a page

- **WHEN** the user deletes a page
- **THEN** the pages in it and all their views go with it into the trash, and what was on them stays
- **AND** Undo and the trash bring everything back, with what was on it

#### Scenario: Two computers

- **WHEN** something is put on different pages in two places at the same time
- **THEN** it is on all of them
- **AND** when two pages were put into each other, both still exist, and one of them is on the first level
