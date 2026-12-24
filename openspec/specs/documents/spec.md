# Documents

## Purpose

Rich text for explanations and answers. Each concept and each question owns at most one document, which is created with the first thing written into it.

## Requirements

### Requirement: Rich-text editing

The app SHALL offer headings, bold, italic, underline, strikethrough, inline code, nested bullet, numbered and check lists, quotes, dividers, tables, code blocks with highlighting, links and images.

#### Scenario: Keyboard only

- **WHEN** the user types Markdown shortcuts such as "## " or "- ", or "/" for the block menu
- **THEN** the corresponding block is created without touching the mouse

#### Scenario: Reload

- **WHEN** the page is reloaded after editing
- **THEN** the document has the same structure and formatting

### Requirement: Images

The app SHALL store pasted, dropped and uploaded images with the workspace, separate from the text.

#### Scenario: Paste an image

- **WHEN** an image is pasted into a document
- **THEN** it appears at once and is still there after a reload

### Requirement: Loading on demand

The app SHALL load a document only when it is shown and SHALL keep recently used documents available.

#### Scenario: Loading fails

- **WHEN** a document cannot be loaded
- **THEN** the app says so and offers another attempt, and never shows an empty document instead

### Requirement: Reading without the editor

The app SHALL show documents in reading contexts, such as fundamentals and practice, with the same appearance as in the editor.

#### Scenario: Many documents

- **WHEN** the fundamentals of a topic are opened
- **THEN** all of their documents are readable as one continuous text
