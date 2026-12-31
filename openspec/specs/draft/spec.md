# Draft

## Purpose

A second workspace for ideas in life, beside the main one and the [Wiki](../wiki/spec.md). It works like the main one, but nothing in it is practiced, nothing of it turns up there, and what does not matter can be thrown away at once, while the rest stays for good. What is said here about going from one workspace to another, and about keeping them apart, is true for all three.

## Requirements

### Requirement: Everything but questions

The app SHALL have a second workspace called Draft under `/draft`, with the same concepts, connections, boards, drawings, texts with diagrams, topics, pages, templates, saved views, side panel, search, history and trash as the main one. It SHALL have no questions, no practice and no revision, and mention none of them.

#### Scenario: The first time

- **WHEN** the user opens Draft for the first time
- **THEN** it is empty, except for the kinds of connections, which are those of the main one

#### Scenario: An address about questions

- **WHEN** the user opens `/draft/questions` or `/draft/revision`
- **THEN** the app says that there is no page at this address

#### Scenario: A question for Draft

- **WHEN** a program or an AI wants to store a question, a review, an attempt or a page for questions in Draft
- **THEN** the server refuses it and says that questions belong in the main workspace

### Requirement: Nothing gets into another workspace

What is in one workspace SHALL NOT appear in another one: not in lists, numbers, the search, the history, the trash or the AI activity, not with its address, and not for a program or an AI that asks about another one. The password, the settings, who has access and the space for files SHALL be the same for all.

#### Scenario: Searching

- **WHEN** the user searches in one workspace for words that are only in another one
- **THEN** nothing is found

#### Scenario: The address of something in another workspace

- **WHEN** the user opens a concept with an address that names the wrong workspace
- **THEN** the app says that it does not exist

#### Scenario: A link to the main workspace

- **WHEN** the user clicks a link in Draft whose address has `/main` in it, or is a whole one without a workspace
- **THEN** it opens the main workspace in a new tab

#### Scenario: Concepts that were copied in another workspace

- **WHEN** the user pastes them on a board
- **THEN** none is placed, and the app says in which workspace they are

### Requirement: The kinds of connections are shared

The main workspace and Draft SHALL have the same kinds of connections, whoever changes them and wherever. The settings SHALL say so where the kinds are, and count only the connections of the workspace in which they are open.

#### Scenario: Changing a kind

- **WHEN** the user adds, renames, recolors or moves a kind in one workspace
- **THEN** it is the same in the other one, also in a tab that is open there

#### Scenario: Deleting a kind that the other workspace uses

- **WHEN** the user deletes a kind in one workspace
- **THEN** the connections of both become “related to”, and the kind is in the trash of both
- **AND** the connections of both have it again when he undoes it or restores it in either

#### Scenario: Both were different

- **WHEN** the user opens the app after the kinds were separate, or after restoring a backup
- **THEN** both have all kinds, with the wording that was changed last
- **AND** a kind that Draft has had from the beginning goes when the main workspace does not have it and no connection in Draft uses it

### Requirement: Going from one to the other

The sidebar SHALL say at the top in which workspace the user is, with an icon and a color, and open a menu that says what each is for and leads to it, as Ctrl+K does. G and D lead to Draft and back, G and W to the Wiki and back. [Render](../render/spec.md) is in the same menu. The title of the tab SHALL name Draft and the Wiki, because everything else looks much the same.

#### Scenario: Not opened before in this tab

- **WHEN** the user goes to a workspace where this tab has not been yet
- **THEN** it opens on the first page of its sidebar: Boards in Draft, Knowledge in the main workspace, the wikis in the Wiki

#### Scenario: There and back

- **WHEN** the user goes to another workspace and comes back
- **THEN** he is where he was, with the same page and side panel

#### Scenario: Right after writing

- **WHEN** the user goes to another workspace right after typing or pasting an image
- **THEN** all of it is saved before, also an image that is still being read or downloaded, unless it needs more than ten seconds
- **AND** the sidebar shows at once which workspace was chosen

#### Scenario: Without a connection

- **WHEN** the server cannot be reached
- **THEN** the app stays where it is and says why, and the user can go on writing

#### Scenario: Several at once

- **WHEN** the user opens another workspace in a new tab with Ctrl+click
- **THEN** both can be used at the same time, and what is written in one tab stays in its workspace

### Requirement: Mark as High

“Mark as High” in Draft SHALL give the priority High to every concept that is on a board with the priority High. On a drawing, that is every concept to which a shape leads.

#### Scenario: Taking it back

- **WHEN** the user undoes it
- **THEN** all of these concepts have the priority from before, in one step

#### Scenario: Nothing to do

- **WHEN** every such concept is High already, or no board is High
- **THEN** the app says which of both it is

### Requirement: Clean up

“Clean up” in Draft SHALL move every board that is not High to the trash, and every concept that is neither High nor on a High board, whether or not “Mark as High” was used before. It SHALL show what goes and how much stays before anything happens.

#### Scenario: Looking first

- **WHEN** the user chooses “Clean up”
- **THEN** a dialog names every board and every concept that would go, and warns when nothing would stay
- **AND** nothing has happened when he closes it

#### Scenario: Something was changed in between

- **WHEN** something on the list has become High before the user agrees, also on another computer
- **THEN** it stays, and nothing goes that was not on the list

#### Scenario: Bringing it back

- **WHEN** the user chooses “Undo”, or restores the entry in the trash
- **THEN** all of it is back, with the places on the boards

#### Scenario: Nobody can tell what is needed

- **WHEN** the server cannot be reached, or a drawing with the priority High cannot be read
- **THEN** nothing goes, and the app says why

### Requirement: Backups of Draft

A backup from the settings SHALL contain the workspace in which it is made. Those of Draft and of the Wiki SHALL have no settings, and the app SHALL NOT remind of them.

#### Scenario: The wrong workspace

- **WHEN** the user wants to restore a backup in another workspace
- **THEN** the app refuses it and says where it belongs, and nothing is changed
