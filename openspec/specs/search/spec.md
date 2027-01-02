# Search

## Purpose

Ctrl+K finds every concept and every word that the user has written, from every page, and runs commands.

## Requirements

### Requirement: Search and commands

The app SHALL find concepts and topics from any page and run common commands, opened with Ctrl+K. It SHALL find concepts by
name, by their [other names](../concepts/spec.md#requirement-other-names), and by what is written on their pages, in their drawings, in notes and in "Missed", as people type words: upper or lower case, with or without
accents, only the beginning of a word, several words in any order.

#### Scenario: Faster than the list

- **WHEN** the user types and presses Enter before the list shows what fits to the words
- **THEN** the first entry for these words opens, and never one from the list before, also when only pages have the words and their results are still on the way
- **AND** when nothing fits, or a filter changes meanwhile, this Enter is forgotten, and nothing opens later without another one

#### Scenario: Open a result

- **WHEN** the user chooses a concept
- **THEN** it opens in the side panel on top of the current page

#### Scenario: Explore a result

- **WHEN** the user clicks "Explore" at the right of a concept that was found, by its name or by what is in it, or presses Alt+Enter on it
- **THEN** the search closes, and the exploration of this concept opens

#### Scenario: Words inside of a page

- **WHEN** the words are only on the page of a concept
- **THEN** the result shows the passage around the words with the words emphasized
- **AND** choosing it opens the concept at this passage, which is marked for a moment, also in a new tab with Ctrl+Enter
- **AND** when that concept is the page itself, the page goes to the passage instead of opening the same text beside it

#### Scenario: Words in a drawing or a note

- **WHEN** the words are only in a drawing, or in a note on words, a block or a node
- **THEN** the result says where they are, and choosing it leads there

#### Scenario: Words on a knowledge graph

- **WHEN** the user chooses a result whose words are on a node of a knowledge graph
- **THEN** the graph opens with this node selected and in the middle, also in a new tab
- **AND** when several nodes have the words, "Find on this graph" is open with them, and he chooses

#### Scenario: More than the list shows

- **WHEN** more names or more pages fit than the list has at first
- **THEN** "Show more" stands below them with how many there are, and the search stays open when it is chosen, with the mouse or with Enter
- **AND** other words begin with the short list again

#### Scenario: Results from pages arrive later

- **WHEN** results from pages arrive while the user already looks at names
- **THEN** they come after everything that was there, nothing moves, and the selected result stays selected
- **AND** something that is found by its name does not appear a second time

#### Scenario: What was written just now

- **WHEN** the user searches for something typed a moment ago
- **THEN** it is found, because the app saves before it searches

#### Scenario: Very many new texts

- **WHEN** very many texts were added at once, for example by restoring a backup
- **THEN** the app says that it is still searching until all of them are searched, and nothing is left out without a word

#### Scenario: No connection

- **WHEN** the server cannot be reached
- **THEN** names are still found, and one line says that texts cannot be searched now

#### Scenario: Typing at once

- **WHEN** the user presses Ctrl+K while writing and types on without waiting
- **THEN** every letter goes into the search and none into the text

#### Scenario: What can be done

- **WHEN** the user types the name of a command, such as "New mindmap", "Practice" or "Explore"
- **THEN** it is offered where it makes sense, for example for the concept that is open

### Requirement: Filters of the search

The search SHALL find everything unless the user chooses filters under its field: types of things, topics, and names only instead of texts too. Several values of one filter SHALL mean
any of them, and different filters all of them. Filters SHALL count for names and for texts in the same way, hold until the
search is closed, and be visible as long as they are on.

#### Scenario: A topic

- **WHEN** the user chooses a topic
- **THEN** concepts of this topic and of everything below it are found

#### Scenario: Filters without words

- **WHEN** a filter is on and nothing is typed
- **THEN** what fits is listed by name, and the list says how many there are in all

#### Scenario: Nothing found

- **WHEN** nothing fits while filters are on
- **THEN** the search says that this is because of the filters, and offers to search everything

#### Scenario: Removing all filters

- **WHEN** the user presses "Clear filters" or its shortcut
- **THEN** everything is found again, with the words that he has typed
