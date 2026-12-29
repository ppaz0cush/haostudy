# Questions

## Purpose

A database of interview questions with rich answers, their relation to knowledge, and a record of how well each one was recalled.

## Requirements

### Requirement: Question table

The app SHALL list questions with the same table features as concepts, filtered by text (in the wording and the note), topic, status, confidence, priority, time since the last review, related knowledge, missing answer and archived state. Topic and related knowledge SHALL each have a condition: contains any of the chosen ones, does not contain any of them, is empty, or is not empty.

#### Scenario: A topic without a part of it

- **WHEN** the user filters by the topic Java and by knowledge that does not contain Hibernate
- **THEN** the table shows the questions about Java that are not linked to Hibernate, and "Practice these" takes exactly those

#### Scenario: Not filed yet

- **WHEN** the user chooses "Is empty" for the topic
- **THEN** the table shows the questions without any topic, whatever was chosen before, and the choice is back with "Contains"

#### Scenario: Views from before there were conditions

- **WHEN** the app opens or restores such a view
- **THEN** it means "Contains", and shows the same questions as before

#### Scenario: A thousand questions

- **WHEN** the user types into the filter with 1,000 questions present
- **THEN** the table updates within 100 ms

### Requirement: Advanced filter

The app SHALL filter questions by any number of conditions on the same properties, joined by "and" or "or", with one level of groups, in addition to the other filters.

#### Scenario: Conditions with "and" and "or"

- **WHEN** the user opens the advanced filter and asks for the topic Java, not the topic Spring, and a group of high priority or weak confidence
- **THEN** the table shows what meets all of it, in addition to the other filters, and the button says how many conditions there are
- **AND** a view saves the conditions, and "Practice these" takes exactly what they show

#### Scenario: A condition that says nothing

- **WHEN** a condition is only half chosen or switched off for a moment, also in a group with "or"
- **THEN** the table is as if it was not there, and the button says how many of all conditions apply

#### Scenario: New question in a filtered table

- **WHEN** the user adds a question while the filter asks every question for a topic or for knowledge
- **THEN** the new question gets them, but nothing that only one part of an "or" asks for

### Requirement: Hidden answers

The app SHALL keep an answer hidden until the user asks for it, every time a question is opened.

#### Scenario: Reveal

- **WHEN** the user opens a question and presses Space
- **THEN** the answer appears together with the question how well it was recalled

#### Scenario: Address of a passage

- **WHEN** a question is opened at a passage of its answer, for example from the search
- **THEN** the answer is hidden as always, and is shown at this passage once it is revealed

#### Scenario: No answer yet

- **WHEN** a question has no answer
- **THEN** the editor is shown right away, because there is nothing to hide

### Requirement: Status

The app SHALL show how far a question is with the same values as for concepts: New, Editing, Learning or Solid. The user sets it by hand in the table, for one or many questions, among the properties, and while practicing. A new question is New unless the user has chosen another default.

#### Scenario: Practice

- **WHEN** the user rates a recall, however good it was
- **THEN** the status stays as it is, because the user decides when a question is solid

#### Scenario: Practice what is being learned

- **WHEN** the user filters the table by a status and chooses "Practice these"
- **THEN** the session contains exactly those questions

#### Scenario: Data from before questions had a status

- **WHEN** the app opens or restores such data
- **THEN** every question is New, and saved views show the same questions as before

### Requirement: Recall rating

The app SHALL record a review with a rating from 1 (blank) to 5 (fluent) and update confidence, last review and review count.

#### Scenario: Correction

- **WHEN** the user rates again right after rating
- **THEN** the review is corrected and no second one is recorded

#### Scenario: Another attempt

- **WHEN** the user hides the answer, reveals it and rates again, or rates again more than five minutes later
- **THEN** a second review is recorded and the first one stays as it is
- **AND** what was written from memory can be kept with its review (see `attempts`)

#### Scenario: Undo

- **WHEN** the user chooses Undo in the message after rating
- **THEN** the review is removed, and confidence, last review and review count are as before
- **AND** taking back several reviews in any order leaves the question as it was before all of them

#### Scenario: Undoing a correction

- **WHEN** a correction is undone after the question was reviewed again
- **THEN** the corrected review says again what it said before, and the confidence stays that of the last review
- **AND** a confidence that was set by hand since then stays as well

#### Scenario: Rated in two tabs

- **WHEN** the same question is rated in two tabs or on two computers
- **THEN** both reviews are kept, and the number of reviews is the number of those that exist

#### Scenario: Confidence by hand

- **WHEN** the user changes the confidence as a property
- **THEN** no review is recorded

### Requirement: Note

The app SHALL keep one note per question for what to remember next time, such as a weak point. It is saved while typing.

#### Scenario: No hints

- **WHEN** a question is opened or practiced and its answer is still hidden
- **THEN** its note is hidden as well, and appears above the answer when that is revealed

#### Scenario: Before an interview

- **WHEN** the user looks through the question table
- **THEN** the notes are shown in a column and can be edited there

#### Scenario: A note with several lines

- **WHEN** a note or the wording of a question has line breaks
- **THEN** the table shows up to five lines of it in a row that is as high as they need, and practicing shows the whole wording

#### Scenario: Leaving at once

- **WHEN** the user closes the page or goes to another question right after typing
- **THEN** the note is complete and belongs to the question it was written for

### Requirement: No references

The app SHALL NOT show references of a question, neither on its page nor while practicing nor in its history. It SHALL keep those that are stored, in the data and in backups, and SHALL still accept them from programs and AIs, which are told to leave them out.

#### Scenario: A question that has some

- **WHEN** a question with references from an earlier version, a backup or an AI is opened or practiced
- **THEN** they are not shown, and they are still stored after the question was changed

### Requirement: Mentioned in

The app SHALL show on the page and in the side panel of a question which concepts and other questions link to it in their text, in the same way as for a concept (see `knowledge`).

#### Scenario: No hints

- **WHEN** the answer of the question that is shown is still hidden
- **THEN** "Mentioned in" lists who links to it, and nothing about what its own answer links to

### Requirement: Creation from anywhere

The app SHALL create a question from its wording alone, from any page, and from a concept or board node with topic and concept already linked.

#### Scenario: From a concept

- **WHEN** the user adds a question to a concept
- **THEN** the question belongs to the concept's topics and lists it as related knowledge

### Requirement: Topics of related knowledge

The app SHALL add the topics of a concept to a question when the concept is linked to it, for one or many questions, and take both back in one step.

#### Scenario: The knowledge without its topic

- **WHEN** the user links Hibernate, which belongs to Java, and then removes the topic Java from the question
- **THEN** Hibernate stays linked, and Java does not come back when other knowledge without this topic is linked or removed

#### Scenario: Knowledge is unlinked

- **WHEN** the user removes a concept from a question
- **THEN** the topics of the question stay as they are
