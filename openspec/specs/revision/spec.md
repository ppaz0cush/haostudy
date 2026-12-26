# Revision

## Purpose

Prepares for an interview: read the basics of a topic, then practice its questions, without opening every concept in a graph.

## Requirements

### Requirement: Topic page

The app SHALL show fundamentals, boards, questions and concepts of a topic on one page.

#### Scenario: Topic without a board

- **WHEN** a topic has no board
- **THEN** the app offers to create one from its concepts, arranged by their connections

### Requirement: Fundamentals

The app SHALL present chosen concepts of a topic as one continuous text in an order the user decides, with their status visible and editable.

#### Scenario: Reorder

- **WHEN** the user moves an entry in the outline
- **THEN** the text follows, and the order is kept

### Requirement: Session selection

The app SHALL build a session from topics, a focus (needs practice, not seen lately, high priority, everything), an order and a number of questions, and state beforehand how many questions match.

#### Scenario: Needs practice, weakest first

- **WHEN** the user starts a session with these choices
- **THEN** unrated questions come first, then those with the lowest confidence

#### Scenario: From a table

- **WHEN** the user chooses "Practice these" in a question table
- **THEN** the session contains the filtered or selected questions in the visible order

### Requirement: Practice

The app SHALL show one question at a time, with a field for sketching an attempt, a hidden answer, a rating, and the question's note and the related knowledge after revealing.

#### Scenario: Nothing helps with the answer

- **WHEN** a question appears
- **THEN** only its wording and its links are shown, without topics, priority, status, confidence and last review
- **AND** they appear below it together with the answer, and the wording stays where it is

#### Scenario: Keyboard flow

- **WHEN** the user presses Space and then a number from 1 to 5
- **THEN** the answer is revealed, the recall is recorded, and the next question appears

#### Scenario: Typing at once

- **WHEN** a question appears and the user starts to type
- **THEN** the words are written into the attempt, and none of the letters is a shortcut
- **AND** Escape leaves the field, after which S skips the question

#### Scenario: Keys in the empty field

- **WHEN** nothing is written yet and the user presses Space, the left arrow or undo
- **THEN** the answer is revealed, the question before is shown, or the last rating is undone, as if the field was not there

#### Scenario: Revealing what was attempted

- **WHEN** something is written
- **THEN** Space writes a space, Ctrl+Enter reveals the answer, and the buttons name the keys that work at the moment

#### Scenario: Interrupted session

- **WHEN** the app is closed during a session
- **THEN** the session can be continued at the same question later, with the attempt that was sketched for it

#### Scenario: The attempt has done its job

- **WHEN** a question is rated or skipped
- **THEN** what was sketched for it is gone, because what to remember belongs into the note

#### Scenario: More than a sketch

- **WHEN** a question needs room, a drawing or a clock
- **THEN** a full attempt can be started, which is kept (see `attempts`)

#### Scenario: Going back

- **WHEN** the user goes back to a question that was rated in this session and rates it again
- **THEN** its review is corrected, however long ago it was made, and no second one is recorded

#### Scenario: Practicing in two tabs

- **WHEN** a session is open in two tabs and the user goes on in one of them
- **THEN** the other tab shows the same question, and nothing that was rated or skipped is asked again

### Requirement: Session result

The app SHALL summarize a finished session and offer to practice the weak and skipped questions again.

#### Scenario: Practice again

- **WHEN** a session ends with ratings below "Good"
- **THEN** one action starts a new session with exactly those and the skipped questions

#### Scenario: A rating is taken back

- **WHEN** a rating of this session is undone, during the session or after it
- **THEN** the result counts the question as skipped
