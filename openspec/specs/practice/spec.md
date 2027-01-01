# Practice

## Purpose

Going through a table view one concept at a time: answer without looking, open the page, rate yourself. It works for every type, and only in Tech.

## Requirements

### Requirement: Practicing a table view

Every table view in Tech SHALL have a button that practices exactly the concepts that it shows, and says how many there are. Life SHALL have nothing of it.

#### Scenario: Begin

- **WHEN** the user presses "Practice 12"
- **THEN** he sees the name of the first concept with all its lines, and nothing else that could help

#### Scenario: Show the answer

- **WHEN** the user presses Space or "Show answer"
- **THEN** the page appears, with its other names above it, and with "Missed" and the priority below it, which he can change, and No, Partly and Good

#### Scenario: Rate

- **WHEN** the user presses 1, 2 or 3
- **THEN** No, Partly or Good is stored at once as the last result of the concept, and the next one comes

### Requirement: Two orders

The user SHALL be able to choose between "Random" and "Weak first", and each table view SHALL remember it.

#### Scenario: Random

- **WHEN** the order is random
- **THEN** everything is mixed, and what was just practiced is left out: No comes again tomorrow, Partly in 3 days, Good in a week

#### Scenario: Weak first

- **WHEN** the order is "Weak first"
- **THEN** the weakest topics come first, and in them the weakest concepts, and nothing is left out

#### Scenario: Long ago

- **WHEN** a result is older than 3 months
- **THEN** the concept counts as not practiced

### Requirement: Stopping and going on

The user SHALL be able to stop at any time without losing anything, and to find back.

#### Scenario: Looking at something else

- **WHEN** the user goes to another page while he practices
- **THEN** the left side shows how far he is, and a click leads back to the same concept, also after a reload

#### Scenario: The end

- **WHEN** the last concept was rated
- **THEN** he sees how it went, and can repeat what was not good

#### Scenario: A concept is deleted meanwhile

- **WHEN** a concept that would still come is deleted
- **THEN** it is left out

### Requirement: Correcting a result

"Back" SHALL lead to the concept before and correct its rating instead of adding one. The user SHALL be able to correct the date of the last result.

#### Scenario: A wrong key

- **WHEN** the user presses the wrong number, goes back and rates again
- **THEN** the concept has one result of this practice, the second one

#### Scenario: Two computers

- **WHEN** the same concept is rated on two computers that do not know of each other
- **THEN** both results are kept and counted

### Requirement: Results are kept

Every result SHALL stay on the page of its concept with its date. There SHALL be no plan, no reminder, no goal and no clock.

#### Scenario: Looking back

- **WHEN** the user opens the results of a concept
- **THEN** he sees all of them, latest first
