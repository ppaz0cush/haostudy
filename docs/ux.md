# UX conventions

The app is used for hours. It should feel like Excalidraw or Linear: immediate, dense, quiet. The existing screens show what is meant.

## Principles

1. **Speed is the feature.** Feedback within a frame. No spinners for data that is in memory; loading indicators
   appear only after a moment. Never wait for a save.
2. **Create with a name, refine later.** No forms with required fields. Everything has a default.
3. **Do not lose the place.** Details open beside the current page. Filters, scroll position and zoom survive.
4. **Undo instead of asking.** Deleting is immediate and offers Undo. Only replacing the whole workspace and
   deleting for good ask first. Deleting a concept that is used elsewhere shows a list of these places before, and deleting a kind of line says
   how many lines change in Tech and in Life, because one of them is not on the screen. There is Undo as well.
5. **Explain consequences in place.** "Its concepts get the topic above it."
6. **Answers stay hidden** in practice until the user asks. Nothing may reveal them by accident, for example a preview.

## Patterns

| Need                         | Use                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| Choose one of a few values   | `openChoiceList`, or `choiceEntries` in a menu, with a list of `Choice`               |
| Choose where all are visible | `Segmented`, or `RadioGroup` for a look of its own: Tab, then the arrow keys          |
| Choose from many             | `OptionPicker` in a popover: type, Enter, stays open for more                         |
| Refer to something in a text | “@” in every document (`MentionMenu`): type, Enter. “New concept” needs ↓ before      |
| Point to a concept           | `openConceptPicker`: begins with the words, so Enter takes their concept or a new one |
| Change what is in that list  | `renderEditor` with an `OptionEditor`: pencil or F2, then back to the list            |
| Put a list into an order     | `useRowDrag`, in a list with `onReorder` of `OptionPicker`                            |
| Edit text                    | `InlineEdit`: looks like text, Enter or leaving saves, Escape restores                |
| Something cannot be taken    | One sentence below the field (`problemOf`), and what was typed stays in it            |
| Ask for a name in a form     | `LineInput`: Enter sends the form                                                     |
| A page for a long text       | `ReadingPage`: the text with its outline beside it                                    |
| Offer a beginning            | One quiet line in what is empty (`StartLine`). Nobody has to dismiss it               |
| Actions on an item           | Right click everywhere. The same entries behind a "…" button on full pages            |
| Actions on several           | Select with checkbox, X, Shift or Ctrl; the filter row turns into a toolbar           |
| Filter                       | `FilterButton`, always visible: a filter is one click away                            |
| Filter with "and", "or"      | `ConditionEditor`: one list of conditions with a group, for what buttons cannot       |
| Filter by days               | `openDates`: today, the last days, or from one day to another                         |
| Confirmation with a way back | `toast` with an Undo action. It mentions the trash when knowledge was deleted         |
| Work that blocks the app     | `showProgress`: a dialog that cannot be closed, only while all data is replaced       |
| Work that takes a while      | A line where it was started, also after coming back: `JobEntry`. The app goes on      |
| Bad news that must be read   | `tell`. A `toast` disappears after a few seconds                                      |
| How long ago something was   | `RelativeTime`: goes on while a page stays open, the exact time is in its tooltip     |
| Nothing to show              | `EmptyState` with the next sensible action                                            |
| Something others can see     | A quiet word at its top, which offers to end it: `SharedButton`                       |
| Nobody would miss it         | Nothing at all, without a heading: `AppearsIn`                                        |
| Not in memory, being loaded  | `useLoaded` with `Loading`, which appears only after a moment                         |
| It could not be loaded       | `LoadProblem`: says why, and offers another attempt                                   |

**Everything the user writes can have several lines.** Shift+Enter starts a new one, and in notes Enter does. A field grows up to five lines (`MAX_LINES`)
and scrolls then. Only the name of a concept on its page is always there completely. A row of a table is as high as its line breaks need, also up to five lines: give the column `text`, and show it with `CELL_TEXT`. Nothing is
ever cut off in what is stored. Where there is only one line, such as in the sidebar, in tabs, tags and menus, a line break looks like a space. Only searches,
addresses, dates, passwords, names of keys and captions of drawings have a single line.

In tables, a click on the title opens the item, and a click on a cell that can be changed edits it.

Text is never lost, however the user leaves it: with a click elsewhere, by going to another record or by closing the tab. A field that
saves on its own uses `useWhenLeaving`. Switching to another window saves as well, but the field stays open: coming back, the user types
on, and Escape still restores what was there before. Where the same place shows one record after the other, give the field the record's id as `key`.
Otherwise the text ends up in the next record.

Nothing moves while the user is busy with something else. What comes and goes has its space reserved, and
a number that changes with every keystroke does not stand next to tabs. Opening the side panel makes the page narrower: what wraps
there would push the content down, so filters that are not in use become icons, first those that are needed less often (`isMinor`). Only in a small window do the buttons of a page go on below: what cannot be reached is worse. A title is complete as long as there is room, and what stands
behind it gives way first (`PageHeader`).

## What everything new has

- **What can be done with a thing can be done wherever it is shown:** in the table, on its page, in a drawing and while exploring. With the keyboard when it is
  frequent, for several at once where that makes sense, and always with a way back.
- **A property** is seen and changed in the table, on the page and in the side panel: it is one of the facts in `features/fields`. It can be filtered and sorted (`tableFields` in the domain), and have a default for new
  concepts, where that helps. Copies keep it, and programs can read and change it.
- **A page** has an address of its own, can be reached with the keyboard, opens without a connection, and says something sensible while it is empty,
  loading or broken.
- **Everything** can also be done by an AI that is connected: with a tool (`server/ai/README.md`), under a name that the user knows from the screen. Changes that an AI makes
  can be taken back as one.
- **Everything is in both workspaces,** without any work, unless the user asks to hide it in one. Only what is about practice and its results asks `IS_PRACTICED` (`src/shared/config/space.ts`), because Life has none.
- **The page "How it works"** in the settings is for looking something up that he has forgotten. What is new and not visible at once, or works in another way, is in
  `src/features/settings/how-it-works/chapters.tsx` as well, in one short line, for which another one goes.
- **What only the server knows,** such as the history, says that it needs a connection. Everything else goes on without one.

## Keyboard

Single letters act on the active row or node, `G` followed by a letter navigates, Ctrl+K finds everything. The arrow keys reach the
table of a page from everywhere on it (`useTableKeys`). After creating something, the keyboard is where the user goes on: in the
document of a new concept, below a pasted image, below the first heading of a template.
`src/shared/shortcuts/registry.ts` is the complete list. New shortcuts go there first, which adds them to the help.

## Look

- All colors, sizes and fonts are tokens in `src/shared/styles/tokens.css`. Components never contain hex values.
- Text is easy to read on every surface, at least 4.5 to 1. `tokens.test.ts` measures it. `bg-active` and `bg-accent-soft` make faint text
  on them stronger on their own.
- **There is one list of colors** (`COLORS` in the domain), whatever gets one: topics, choices, kinds of line, nodes, and words, blocks and cells of a page. `colorEntries` and `ColorChoice` offer it, and
  `tokens.css` has the hue and strength of each. Only Excalidraw has colors of its own.
- Colored things carry meaning: topic, status, priority, kind of line, kind of callout. Everything else is neutral.
- One primary button per view. Icons support labels; icon-only buttons need a tooltip with their name.
- Both themes matter. The user works in the dark one, and the page opts out of the Dark Reader extension.

## Wording

Plain English in sentence case. Say what happens to the user's knowledge, not what the system does: "Practice
12", not "Start session"; "could not be saved", not "Error 500". "Line" is the word for a
relationship. "Solid" is a status, about how good a page is; about recall, say "last result".
