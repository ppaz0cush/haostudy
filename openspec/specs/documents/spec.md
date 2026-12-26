# Documents

## Purpose

Rich text for explanations and answers. Each concept and each question owns at most one document, which is created with the first thing written into it.

## Requirements

### Requirement: Rich-text editing

The app SHALL offer headings, bold, italic, underline, strikethrough, inline code, nested bullet, numbered and check lists, quotes, dividers, tables, code blocks with highlighting, links and images.

#### Scenario: Keyboard only

- **WHEN** the user types Markdown shortcuts such as "## " or "- ", or "/" for the block menu
- **THEN** the corresponding block is created without touching the mouse

#### Scenario: Empty space below the text

- **WHEN** the user clicks below the last line of a concept's document
- **THEN** typing continues at its end, or in a new line if it ends with something like a table
- **AND** the click alone does not change a text

#### Scenario: Reload

- **WHEN** the page is reloaded after editing
- **THEN** the document has the same structure and formatting

### Requirement: Links between texts

The app SHALL offer concepts and questions by title after "@" in every text, and SHALL insert the chosen one as a normal link to its address. The app SHALL NOT change the words of a link on its own.

#### Scenario: Link while writing

- **WHEN** the user types "@flash" into an answer, presses Enter on "Flash sale", and goes on typing
- **THEN** the text contains a link with the title, and what follows is normal text

#### Scenario: Something that does not exist yet

- **WHEN** no concept has the title that was typed after "@"
- **THEN** the last entry of the list creates it, with the topics of the text it is mentioned in
- **AND** when nothing else fits, the entry is not chosen in advance, because Enter without a choice only starts a new line

#### Scenario: Another reason for "@"

- **WHEN** the user writes an e-mail address, code, a name such as "@levelsio" or a sentence that contains "@", or presses Escape in the list
- **THEN** the text stays as it was typed, Enter starts a new line, and nothing is created

#### Scenario: Undo

- **WHEN** the user presses Ctrl+Z after inserting a link
- **THEN** what was typed after "@" is there again, and the text before it is untouched

#### Scenario: Open a link

- **WHEN** the user clicks such a link, in the editor or where a text is only read
- **THEN** the concept or question opens in the side panel

#### Scenario: Renamed

- **WHEN** a concept is renamed that a text links to
- **THEN** the link still opens it, and its words stay as the user wrote them

#### Scenario: Deleted

- **WHEN** a concept is deleted that a text links to
- **THEN** the text and the link stay, a click says that the concept no longer exists and leads to the trash, and the link works again once it is restored

### Requirement: One document in several places

The app SHALL keep everything that is written into a document that is open in more than one place, be it the page and the side panel or two tabs, and SHALL show it in all of them.

#### Scenario: Page and side panel

- **WHEN** the user writes on the page and in the side panel, which show the same document
- **THEN** both texts appear in both places and are still there after a reload

#### Scenario: Continue on the page

- **WHEN** the user opens the side panel as a page right after typing in it
- **THEN** the page shows the last words, too

#### Scenario: The first words

- **WHEN** the cursor is in an empty document and its first words are written elsewhere
- **THEN** they appear, and typing goes on below them, in a line of its own, without another click
- **AND** when they cannot be loaded, the app says so, and what is typed is stored together with them

#### Scenario: The same block

- **WHEN** a block was changed in two places before either knew of the other
- **THEN** both versions are kept, one below the other

#### Scenario: Undo

- **WHEN** the user undoes or redoes changes after something was written into the document elsewhere
- **THEN** only what was written here is taken back or repeated
- **AND** what was written elsewhere stays, even in a block that was moved, indented or added here
- **AND** what was removed or moved elsewhere does not return to its former place
- **AND** a step stays as it is when undoing it would lose text, even a single word of a line that was split elsewhere, because the place of that text is gone

#### Scenario: Go on typing

- **WHEN** something is written elsewhere while the cursor is in a paragraph, a nested list or a cell of a table
- **THEN** the cursor stays between the same words, and typing goes on there
- **AND** when its line was removed elsewhere, it moves to other text and never selects a drawing or an image, which typing or pasting would replace

### Requirement: Images

The app SHALL store pasted, dropped and uploaded images with the workspace, separate from the text. It SHALL tell the user when an image could not be stored.

#### Scenario: Paste an image

- **WHEN** an image is pasted into a document
- **THEN** it appears at once and is still there after a reload
- **AND** typing continues below it, and one step of undo takes it back

#### Scenario: Image from a website

- **WHEN** the user copies an image on a website, or drags it from there into a document
- **THEN** the image itself is stored, and is shown even when the website does not exist any more

#### Scenario: Article with images

- **WHEN** formatted text with images is pasted or dropped
- **THEN** every image that the website lets others read is stored
- **AND** a message says how many are only linked, that they disappear when the website removes them, and how to keep them

#### Scenario: Undo while an image is loading

- **WHEN** the user takes back pasting an image from a website before it has arrived, and then brings it back
- **THEN** the image itself is stored, as if nothing had been undone

#### Scenario: Download

- **WHEN** the user downloads a stored image or file in the editor
- **THEN** it is saved under its name and never opened, because a script in it could read the app's data

#### Scenario: Table with a picture of itself

- **WHEN** cells copied from a spreadsheet are pasted, which brings a picture of them along
- **THEN** the document gets the table, not the picture

### Requirement: Loading on demand

The app SHALL load a document only when it is shown and SHALL keep recently used documents available.

#### Scenario: Loading fails

- **WHEN** a document cannot be loaded
- **THEN** the app says so and offers another attempt, and never shows an empty document instead

#### Scenario: Text that got lost

- **WHEN** something was written for a concept or question, and the server does not have it any more
- **THEN** the app says that the text is missing, wherever it would be shown, instead of looking as if nothing had been written
- **AND** it offers the version history, and an empty editor only when the user chooses to write a new text

#### Scenario: The editor cannot be loaded

- **WHEN** a document is opened and the editor itself cannot be fetched, for example without a connection
- **THEN** the document can be read, and "Try again" brings the editor once the server can be reached

### Requirement: Reading without the editor

The app SHALL show documents in reading contexts, such as fundamentals and practice, completely and with the same appearance as in the editor.

#### Scenario: Many documents

- **WHEN** the fundamentals of a topic are opened
- **THEN** all of their documents are readable as one continuous text

#### Scenario: Nested content

- **WHEN** something is nested below any kind of block, such as a table, an image, a drawing or a quote
- **THEN** it is shown below that block and indented, and the content of a toggle is always visible

#### Scenario: Colors and alignment

- **WHEN** text, a whole block or a table cell has a color or an alignment
- **THEN** the reader shows both like the editor, in both themes

#### Scenario: Files

- **WHEN** a document contains a file, a recording or a video
- **THEN** recordings and videos can be played, and a stored file can be saved under its name

#### Scenario: Unknown kind of block

- **WHEN** a document contains a kind of block that this version does not know
- **THEN** the reader names the kind and shows the text and everything nested below it

### Requirement: Content from another version

The app SHALL show a document that contains something this version does not know, SHALL NOT change it, and SHALL say why it cannot be edited.

#### Scenario: Unknown content

- **WHEN** a document contains a kind of block, of content within text, of formatting, or a property that this version does not know, or code that also has other formatting or a link
- **THEN** it is shown for reading, with a notice that names what is unknown
- **AND** the stored document stays exactly as it is

#### Scenario: Unknown content arrives while writing

- **WHEN** another tab adds such content to a document that is being edited
- **THEN** what was written last is stored together with it, and the document is shown for reading from then on

### Requirement: Errors in the side panel

The app SHALL keep an error in the side panel from affecting anything else.

#### Scenario: Unreadable document

- **WHEN** something in the side panel cannot be shown
- **THEN** the panel says why and offers "Try again" and "Close"
- **AND** the page, the sidebar and stepping to the next item keep working

### Requirement: Drawings

The app SHALL let the user draw boxes, arrows, lines and text, and place images, on a canvas that belongs to the document, and SHALL show the result as a picture within the text.

#### Scenario: Insert a drawing

- **WHEN** the user chooses "Drawing" in the block menu
- **THEN** an empty canvas covers the app, without a tool for drawing by hand
- **AND** after closing it with "Done" or Esc, the picture is in the text and writing continues below it

#### Scenario: Change a drawing

- **WHEN** the user clicks on a picture, in the editor or while reading
- **THEN** the canvas opens with everything as it was left
- **AND** after closing it, the keyboard continues where it was, or at the picture when the text was loaded meanwhile

#### Scenario: Wide drawing

- **WHEN** a drawing, or the width that was chosen for it, is wider than the text around it
- **THEN** the picture is as wide as the text, on the page and in the side panel
- **AND** the chosen width is kept for a wider window

#### Scenario: Going back

- **WHEN** the user presses Back in the browser while the canvas is open
- **THEN** the canvas closes as with "Done", and the page behind it is still the same

#### Scenario: Themes

- **WHEN** the theme is changed
- **THEN** the picture follows it, and images in it keep their colors

#### Scenario: Delete and undo

- **WHEN** a drawing is deleted from the text and the deletion is undone
- **THEN** the drawing is back

#### Scenario: Unknown format

- **WHEN** a drawing was made with something this version cannot open
- **THEN** its picture is still shown, and opening it explains the reason without changing it

### Requirement: Copying drawings

The app SHALL copy a drawing as a whole, and SHALL make every copy independent.

#### Scenario: Duplicate

- **WHEN** the user duplicates a drawing, or copies it and pastes it into any document
- **THEN** changing or deleting one of the two does not affect the other

#### Scenario: Copy elements

- **WHEN** elements are copied on one canvas and pasted on another
- **THEN** they are added there, including connections and images

### Requirement: Drawings stay on the computer

The app SHALL NOT request anything from other servers for drawing.

#### Scenario: Only the own server can be reached

- **WHEN** a drawing is opened and nothing but the server of HaoStudy can be reached
- **THEN** all tools and fonts are available

#### Scenario: The canvas cannot be loaded

- **WHEN** a drawing is opened without a connection, and the canvas was not used since the page was opened
- **THEN** the app says so, and "Try again" opens the drawing once the server can be reached
