# Documents

## Purpose

The page of a concept: rich text for explanations and answers, with pictures and [drawings](../drawings/spec.md). Each concept has at most one document, which is created with the first thing written into it.

## Requirements

### Requirement: Rich-text editing

The app SHALL offer headings, bold, italic, underline, strikethrough, inline code, nested bullet, numbered and check lists, parts that can be folded, callouts, quotes, dividers, tables, code blocks with highlighting, links, images and columns.

#### Scenario: Keyboard only

- **WHEN** the user types Markdown shortcuts such as "## " or "- ", or "/" for the block menu
- **THEN** the corresponding block is created without touching the mouse

#### Scenario: Chosen words

- **WHEN** the user chooses words anywhere, also in the side panel, at the right edge or in a table
- **THEN** the bar with everything that can be done with them is completely in the window, in two rows where one is not enough

#### Scenario: Finding a block

- **WHEN** the user types "/" and a word that people use for a block, such as "todo", "hint" or "divider"
- **THEN** the menu offers that block first, whatever its own name is

#### Scenario: A "/" that belongs to the text

- **WHEN** the user types "and/or", an address such as "DELETE /table", or "/" with a word that no block has, and presses Enter
- **THEN** the line stays as it was typed, and the next one begins

#### Scenario: Faster than the editor

- **WHEN** the user creates a concept right after the start and writes on at once, while the editor is still loading
- **THEN** everything that was typed is in the text, and writing goes on behind it

#### Scenario: Empty space below the text

- **WHEN** the user clicks below the last line of a concept's document
- **THEN** typing continues at its end, or in a new line if it ends with something like a table
- **AND** the click alone does not change a text

#### Scenario: Beside drawings and code

- **WHEN** the user goes with the arrow keys above, below or between drawings, dividers and code, where no line is yet, and types, pastes or presses Enter
- **THEN** it is the same as in an empty line at that place, also for an image, in a column and below a box, and nothing is opened

#### Scenario: Delete in front of a table or code

- **WHEN** the user presses Delete at the end of a line above a table or code, or at the end of code above a line
- **THEN** nothing of either is deleted
- **AND** an empty line above a table or code goes, and the cursor stands in what was below it

#### Scenario: Something is written while a drawing is chosen

- **WHEN** a drawing is chosen with the arrow keys, and the user types or picks an emoji in the window of the computer
- **THEN** the drawing stays

#### Scenario: A row above the header

- **WHEN** the user adds a row above the header row of a table, or a column in front of its header column
- **THEN** the new one is the header, also after a reload

#### Scenario: A table that does not fit together

- **WHEN** a program has stored a table whose merged cells reach into each other or out of the table, or leave a place free
- **THEN** the page can be opened and edited, and the table has all its words

#### Scenario: Reload

- **WHEN** the page is reloaded after editing
- **THEN** the document has the same structure and formatting

### Requirement: Callouts

The app SHALL offer boxes that stand out from the text, in five kinds with an icon, a color and a meaning: note, tip, important, warning and caution. A callout SHALL hold several paragraphs, lists and every other kind of block.

#### Scenario: Write a callout

- **WHEN** the user chooses "Callout" in the "/" menu, writes a line and presses Enter
- **THEN** the next line is in the same box
- **AND** Enter in an empty line leads out of it

#### Scenario: Change the kind

- **WHEN** the user presses the icon of a callout
- **THEN** the five kinds are offered with their meaning, and the text stays as it is

#### Scenario: Lines that are written already

- **WHEN** the user selects several lines and turns them into a callout
- **THEN** they are in one box together, and turning it into text again puts them back

#### Scenario: Read, export and give to programs

- **WHEN** a text with a callout is shown read-only, exported as Markdown, put into a backup or read by a program
- **THEN** the kind and everything in the box is there, in Markdown as GitHub writes it ("> [!NOTE]")

### Requirement: Folded parts

The app SHALL offer lines and headings that hide and show what is nested below them, and SHALL never let something be overlooked because it is folded.

#### Scenario: As it was left

- **WHEN** the user opens or closes a part, in the editor or where the text is only read
- **THEN** it is like that wherever this text is shown on this computer
- **AND** the text itself does not change

#### Scenario: A heading with its section

- **WHEN** the user turns a heading into one that folds
- **THEN** everything up to the next heading of the same or a higher level belongs to it and stays open, so that nothing seems to be gone
- **AND** turning it back puts that below it again

#### Scenario: Finding something in it

- **WHEN** the user follows a search result, a link or a heading at the side to something in a closed part
- **THEN** the parts around it are opened

#### Scenario: Looking through

- **WHEN** a text is exported, put into a backup, read by a program or shown in the version history
- **THEN** everything that is folded is there, and in the version history it is open

### Requirement: A page for reading

The full page of a concept SHALL show its text either in full or with its outline beside it. It SHALL remember in this browser which of both was chosen and whether it is for reading or for writing. At first it is the full text for writing.

#### Scenario: Outline or full text

- **WHEN** the user switches between "Outline" and "Full notes"
- **THEN** the same text is shown, and what was written before can still be undone

#### Scenario: Only reading

- **WHEN** the user switches from "Edit" to "View"
- **THEN** the text and its headings can only be read, on this and on every other page, until he switches back

#### Scenario: Only this section

- **WHEN** the user presses Ctrl and the period key, also while typing
- **THEN** only the outline and the chosen section are left on the screen, and choosing another heading shows that one
- **AND** the same keys bring everything back, beginning where the section was

#### Scenario: Full page

- **WHEN** the user chooses "Full page"
- **THEN** it covers the app, and Escape leads back

#### Scenario: Coming back

- **WHEN** the user follows a link to another page and goes back
- **THEN** the text is at the place where he was reading

#### Scenario: Nothing written yet

- **WHEN** the user opens an empty text for reading
- **THEN** the page says so and offers to write something

### Requirement: Outline

The outline SHALL list all headings of the text, and mark the section that is being read. While the page is for writing, the user SHALL be able to add, rename, move and delete sections there. Each change SHALL be a step that can be undone, and SHALL keep everything else in the text.

#### Scenario: Moving a section

- **WHEN** the user moves a heading up, down, in or out in the outline
- **THEN** everything below it moves with it, with its smaller headings, texts and drawings

#### Scenario: Deleting a section

- **WHEN** the user deletes a section
- **THEN** its heading and what is below it are gone, and the message offers Undo

#### Scenario: Folding

- **WHEN** the user folds a heading in the outline
- **THEN** the smaller ones below it are hidden there, and the text stays as it is

### Requirement: Links between texts

The app SHALL offer concepts by name after "@" in every text, and SHALL insert the chosen one as a normal link to its address. The app SHALL NOT change the words of a link on its own.

#### Scenario: Link while writing

- **WHEN** the user types "@flash" on a page, presses Enter on "Flash sale", and goes on typing
- **THEN** the text contains a link with the title, and what follows is normal text

#### Scenario: Something that does not exist yet

- **WHEN** no concept has the title that was typed after "@"
- **THEN** the last entry of the list creates it, with the topics of the page it is mentioned on
- **AND** when nothing else fits, the entry is not chosen in advance, because Enter without a choice only starts a new line

#### Scenario: Another reason for "@"

- **WHEN** the user writes an e-mail address, code, a name such as "@levelsio" or a sentence that contains "@", or presses Escape in the list
- **THEN** the text stays as it was typed, Enter starts a new line, and nothing is created

#### Scenario: Undo

- **WHEN** the user presses Ctrl+Z after inserting a link
- **THEN** what was typed after "@" is there again, and the text before it is untouched

#### Scenario: Open a link

- **WHEN** the user clicks such a link, in the editor or where a text is only read
- **THEN** the concept opens in the side panel

#### Scenario: An address that was copied in the app

- **WHEN** the user pastes the address of a concept, with or without the website and the workspace
- **THEN** it is a link like any other: it opens the side panel, and the concept says that it appears there
- **AND** its words stay as they are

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

#### Scenario: Different points of one list

- **WHEN** the user writes in one point of a list while another tab, computer or AI changes another point of it, however deep they are indented
- **THEN** the list has both changes, and is there once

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

### Requirement: Text from elsewhere

Text that is copied in Notion, Google Docs, on a website, on GitHub or in an AI chat SHALL look the same after pasting: headings, lists, tasks, tables, links, images, code with its language, folded parts and boxes for hints stay what they are.

#### Scenario: Page of a website

- **WHEN** a page with boxes, folded solutions and code is copied on Hello Interview or GitHub and pasted into a document
- **THEN** boxes become callouts of the kind that fits best, solutions can be folded, and code has its language
- **AND** buttons, icons and titles that only repeat the kind of a box are left out

#### Scenario: Text that looks like Markdown

- **WHEN** the plain text of a copied page contains something that Markdown knows as well, such as a comment in its code
- **THEN** the formatted text is used, unless the plain text is the Markdown of all of it

#### Scenario: Markdown

- **WHEN** Markdown is pasted, for example from the copy button of an AI chat
- **THEN** it becomes formatted text, with `> [!NOTE]` and `<details>` as callouts and folded parts

#### Scenario: Into a box

- **WHEN** several paragraphs are pasted while the cursor is in the first line of a callout
- **THEN** all of them are in the callout, and typing goes on behind them

#### Scenario: Page of Notion

- **WHEN** blocks are copied in Notion
- **THEN** callouts, toggles and headings that can be folded stay that
- **AND** when something among them has no equal here, such as a mentioned person, the Markdown that Notion offers with them is used, so that no words are lost

#### Scenario: Folded parts that the website keeps for itself

- **WHEN** a copied page has closed parts whose text is not on the clipboard
- **THEN** their titles are pasted, and a message says how many are without text and how to get it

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

#### Scenario: Closing the page while an image is loading

- **WHEN** an image of a pasted text is still being copied from its website
- **THEN** the app says "Saving…", and the browser asks before the page is closed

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

- **WHEN** something was written for a concept, and the server does not have it any more
- **THEN** the app says that the text is missing, wherever it would be shown, instead of looking as if nothing had been written
- **AND** it offers the version history, and an empty editor only when the user chooses to write a new text

#### Scenario: The editor cannot be loaded

- **WHEN** a document is opened and the editor itself cannot be fetched, for example without a connection
- **THEN** the document can be read, and "Try again" brings the editor once the server can be reached

### Requirement: Reading without the editor

The app SHALL show documents in reading contexts, such as practice and earlier versions, completely and with the same appearance as in the editor.

#### Scenario: Nested content

- **WHEN** something is nested below any kind of block, such as a table, an image, a drawing or a quote
- **THEN** it is shown below that block and indented, except in a callout, where it belongs to the box

#### Scenario: Colors and alignment

- **WHEN** text, a whole block or a table cell has a color or an alignment
- **THEN** the reader shows both like the editor, in both themes

### Requirement: Columns

The user SHALL be able to put blocks of every kind beside each other, in two or more columns. Everything that can be done with a block or a line SHALL be the same in a column. There SHALL be no columns in columns. What stands in them SHALL be shown wherever the page is, and beside each other where there is room.

#### Scenario: Make them

- **WHEN** the user types "/column" and chooses two or three, or drops a block at the right or left edge of another one
- **THEN** they stand beside each other, and he goes on writing in the first one or where he was

#### Scenario: Move a block

- **WHEN** the user drags a block by its handle into a column, out of it, or straight up or down
- **THEN** it stands where the line was shown, and only a line at the edge of a block makes a column

#### Scenario: Change the width

- **WHEN** the user drags the border between two columns
- **THEN** both change, nothing is selected, and one Ctrl+Z takes it back

#### Scenario: Nothing in it any more

- **WHEN** the last block of a column is moved or removed, by the user, by another computer, by an AI or by taking a step back
- **THEN** the column is gone, and one that is left alone becomes ordinary lines of the page with everything that stands in it

#### Scenario: Copy a part

- **WHEN** the user copies from the middle of one column to the middle of another one and pastes it
- **THEN** exactly that is there in columns, or as ordinary lines if he pastes it into a column or if it is from only one

#### Scenario: No room

- **WHEN** the text is too narrow for so many columns, such as in the side panel
- **THEN** they stand below each other, in their order, and become columns again with more room

#### Scenario: Two computers

- **WHEN** two computers change the same columns without knowing of each other
- **THEN** every word of both is there, each block once unless both have changed it, and the shape is that of columns

#### Scenario: From Notion

- **WHEN** a part with columns is copied in Notion and pasted
- **THEN** it has the same columns with the same widths

### Requirement: Colors

Words, whole blocks and the cells of a table SHALL be able to have a color for the letters and one behind them. Everything that offers one SHALL offer "Default" and then the same ten as for topics, lines and nodes, in the same order. Every color SHALL be readable on every other one, in both themes.

#### Scenario: Choose one

- **WHEN** the user chooses words and presses "Colors", or opens "Colors" in the menu of a block, a cell, a row or a column
- **THEN** he can choose letters and background one after the other, the present colors are marked, and every choice is saved

#### Scenario: A color that is not offered any more

- **WHEN** words, a block or a cell are brown or yellow, from before or from Notion
- **THEN** they stay so while the user writes around them, copies them or brings back an old version, and are shown in this color everywhere
- **AND** the menu shows it as the present one, as long as they have it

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

### Requirement: Beginning with a template

An empty page SHALL offer the concepts of the type "template", and insert a copy of the text of the chosen one.

#### Scenario: Choose one

- **WHEN** the user presses Tab on an empty page, or types "/" and the name of a template
- **THEN** its text is there as a copy with its drawings and notes, and one Ctrl+Z takes it back

#### Scenario: A template with a question

- **WHEN** the template has a question in its text
- **THEN** the page gets a question of its own, with the answer of the other one, a number behind its name and a line to this page
- **AND** the same Ctrl+Z takes it back

### Requirement: Questions on a page

The user SHALL be able to put a question on a page with "/". It SHALL be a concept of the type "question" that is connected with this page by a line (see [lines](../lines/spec.md)).

#### Scenario: Reading on

- **WHEN** the user clicks the question on the page
- **THEN** it opens with its own page, which is the answer

### Requirement: Diagrams in Mermaid

The user SHALL be able to put a diagram on a page that is written in Mermaid, mostly by an AI. On the page it SHALL be a quiet label with the name that he has given it, or its kind, wherever the page is shown. What is stored SHALL be the code as he has pasted it. The app SHALL NOT draw it or contain anything that does.

#### Scenario: Add one

- **WHEN** the user chooses "Mermaid" in the "/" menu, pastes the code or a link of mermaid.live, and presses Ctrl+Enter
- **THEN** the label is on the page, and a name is not needed
- **AND** without code, or with a link that cannot be read, nothing is added

#### Scenario: Open it

- **WHEN** the user clicks the label, or presses Enter while it is selected
- **THEN** the diagram is open in a new tab at mermaid.live, where he can zoom and move it

#### Scenario: Code with the usual mistakes of an AI

- **WHEN** the code has something that Mermaid refuses or leaves out, such as brackets in a box or a semicolon in a message, and it is clear what is meant
- **THEN** the diagram that opens has the words as they were meant
- **AND** the stored code stays as it was pasted, and code that works is opened as it is

#### Scenario: Paste onto the page

- **WHEN** the user pastes the code alone, in a `mermaid` code block, in the tags that ChatGPT puts around it, or as a link of mermaid.live
- **THEN** it becomes a diagram, and one Ctrl+Z gives back the text that he pasted
- **AND** what is not certainly a diagram stays text, a link that cannot be read stays a link, and inside of a code block nothing is changed

#### Scenario: Change it

- **WHEN** the user right-clicks the label
- **THEN** he can change the code and the name, copy the code, and delete the diagram
- **AND** where the page can only be read, he can only copy the code

#### Scenario: Find, save and export

- **WHEN** the user searches for the name or for a word of the code, or the page is put into a backup, exported or read by a program
- **THEN** the search leads to the label, and everywhere else the code is there, in Markdown as a `mermaid` code block
