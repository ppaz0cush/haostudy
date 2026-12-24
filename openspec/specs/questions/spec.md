# Questions

## Purpose

A database of interview questions with rich answers, their relation to knowledge, and a record of how well each one was recalled.

## Requirements

### Requirement: Question table

The app SHALL list questions with the same table features as concepts, filtered by text, topic, confidence, priority, difficulty, time since the last review, related knowledge, missing answer and archived state.

#### Scenario: A thousand questions

- **WHEN** the user types into the filter with 1,000 questions present
- **THEN** the table updates within 100 ms

### Requirement: Hidden answers

The app SHALL keep an answer hidden until the user asks for it, every time a question is opened.

#### Scenario: Reveal

- **WHEN** the user opens a question and presses Space
- **THEN** the answer appears together with the question how well it was recalled

#### Scenario: No answer yet

- **WHEN** a question has no answer
- **THEN** the editor is shown right away, because there is nothing to hide

### Requirement: Recall rating

The app SHALL record a review with a rating from 1 (blank) to 5 (fluent) and update confidence, last review and review count.

#### Scenario: Correction

- **WHEN** the user rates again right after rating
- **THEN** the review is corrected and no second one is recorded

#### Scenario: Undo

- **WHEN** the user chooses Undo in the message after rating
- **THEN** the review is removed, and confidence, last review and review count are as before

#### Scenario: Confidence by hand

- **WHEN** the user changes the confidence as a property
- **THEN** no review is recorded

### Requirement: Creation from anywhere

The app SHALL create a question from its wording alone, from any page, and from a concept or board node with topic and concept already linked.

#### Scenario: From a concept

- **WHEN** the user adds a question to a concept
- **THEN** the question belongs to the concept's topics and lists it as related knowledge
