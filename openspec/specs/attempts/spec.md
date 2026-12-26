# Attempts

## Purpose

A complete problem, such as "Design Ticketmaster", practised as in the interview: with room to write and draw, against the clock, and compared with
the answer afterwards. What was written stays with its review, so that the user sees months later how it went.

## Requirements

### Requirement: Starting an attempt

The app SHALL offer a full attempt at a question whose answer is hidden or not written yet, on its page, in its side panel and while practicing, as one quiet line. Nobody
who does not use it SHALL need an additional click or key.

#### Scenario: Room

- **WHEN** the user starts a full attempt
- **THEN** a page opens with the question and its links on top and an empty text below, which has everything that a text can have, including drawings and
  templates, and the user can type at once

#### Scenario: More than expected

- **WHEN** the user has sketched something in practice and then starts a full attempt
- **THEN** the attempt goes on with what was sketched

#### Scenario: Opened by mistake

- **WHEN** the user leaves an attempt within a minute without writing anything
- **THEN** nothing reminds of it, and the next attempt at the question starts with an empty text and the clock at zero

### Requirement: Clock

An attempt SHALL have a clock with the time that the user wants to take: 15 to 90 minutes, or none. The app SHALL remember the choice for the next
attempt; the first one has 45 minutes.

#### Scenario: Time is up

- **WHEN** the chosen time is over
- **THEN** the clock says so, in another color and without a message or a sound, and goes on. The user can write as long as he wants

#### Scenario: Only the time spent writing

- **WHEN** the user compares, or leaves the attempt and continues it later
- **THEN** the clock stands still in between
- **AND** a reload, a crash or up to two minutes without the app do not stop it

#### Scenario: The clock of the computer jumps

- **WHEN** the time of the computer is set back or forth while the user writes
- **THEN** the clock of the attempt does not jump

### Requirement: Nothing is lost

An attempt SHALL be saved while the user writes, like every other text: with a version history, after a crash, in several tabs and on several computers.

#### Scenario: Interrupted

- **WHEN** an attempt was not rated
- **THEN** the question names it as unfinished, on its page and in practice, with the ways to continue it and to throw it away

#### Scenario: Thrown away

- **WHEN** the user throws an attempt away
- **THEN** a message offers Undo, the trash keeps it with its text, and a review that belongs to it stays

### Requirement: Comparing

The app SHALL show the attempt and the answer next to each other, each with its own scroll position, or below each other when there is no room. The note and
the rating SHALL be below both.

#### Scenario: Something is missing

- **WHEN** the user compares and wants to go on writing
- **THEN** one action leads back to the text, and the clock goes on

#### Scenario: Rating

- **WHEN** the user rates the attempt
- **THEN** a review is recorded as in practice, the attempt belongs to it, and the page stays, so that the note can be written
- **AND** rating again on this page corrects the review

#### Scenario: Within a practice session

- **WHEN** the attempt was started from practice, and is rated
- **THEN** the session goes on with the next question, and its result contains the rating

#### Scenario: The question has no answer yet

- **WHEN** the user compares
- **THEN** the answer can be written next to the attempt

### Requirement: Looking back

The reviews of a question SHALL say how long an attempt took, and open it.

#### Scenario: Last month

- **WHEN** the user opens an attempt that was rated earlier
- **THEN** it is shown next to the present answer, with its rating as words, and no key changes it

#### Scenario: The rating is taken back

- **WHEN** the review of an attempt is undone or removed
- **THEN** the attempt stays, and is unfinished again

#### Scenario: The question is deleted

- **WHEN** the user deletes a question and restores it from the trash
- **THEN** its attempts were deleted with it, and are back with their texts, drawings and reviews

### Requirement: Attempts are not knowledge

Attempts SHALL NOT appear in tables, the search, the graph, "Mentioned in" or the numbers of what the user knows. They SHALL be part of every backup.

#### Scenario: A word from an attempt

- **WHEN** the user searches for something that only an attempt says
- **THEN** nothing is found, because it may be wrong

#### Scenario: An AI agent helps

- **WHEN** a program with a key asks for the attempts at a question
- **THEN** it can read them with their texts, for example to say what is missing
- **AND** it can neither change nor create one
