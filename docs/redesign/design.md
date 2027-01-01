# Technical design

How [the model](model.md) is built. The model decides what the user gets, this page how it is stored and who builds it. Where the code shows that something here is wrong, say so to the coordinator
and propose what is better; names of records, fields and functions that others build on are changed only by him.

## The way there

**Old and new code stand side by side, old and new data never share a workspace.** `tech` and `life` are new spaces with statuses of their own (`current-tech`, `current-life`), next to `main`, `draft` and
`wiki`. Only they have the new records; they refuse the old ones, and the old spaces refuse the new ones. So the old app stays green and can be compared, the same id can be in both, and going back to the
version from before needs no change of data: it finds its workspaces exactly as they were.

1. **Foundation** (F0 to F3): the two spaces, records, operations, filters, formats, a first conversion that fills `/tech` with demo content, and the interfaces between the parts.
2. **Parts, at the same time** (A, B, C, E, then D, G, F).
3. **Switch** (S): everything old is removed, with its tests. Specs, documents and scenarios say what is true now.
4. **Moving the data of the website** (L): prepared after the user has tried the new app, rehearsed with invented data only.

Old features are frozen: nobody improves them.

## Data format 21

What is stored only grows ([database.md](../database.md)). Version 21 only adds tables, and columns with a default, and the entry in `MIGRATIONS` only those defaults. **The conversion is a step of its
own** ([below](#old-data)); that it was done is said by the status of the workspace, and in a backup by the name of its app (`haostudy-tech`, `haostudy-life`).

```ts
type Rating = 'no' | 'partly' | 'good';
type FieldValue = readonly Id[] | string | number; // ids of choices, a text or a day (YYYY-MM-DD), a number

interface Concept extends EditableTimestamps {
  id: Id;
  title: string;
  typeId: Id | null; // a choice of the field TYPE_FIELD_ID. Null when its type was deleted: shown as "No type"
  topicIds: readonly Id[]; // only the nearest ones
  status: Status; // as before
  priority: Priority; // as before
  documentId: Id | null;
  missed: string;
  lastResult: Rating | null;
  practicedAt: IsoDateTime | null;
  practiceCount: number;
  values: Readonly<Record<Id, FieldValue>>; // his own fields by id. What is empty is not in it. Column `field_values`
  // description, subpageIds, archivedAt: until S, for the old spaces. New code never uses them
}
interface Topic {
  /* as before, and */ parentId: Id | null;
}
interface Field {
  id: Id;
  name: string;
  holds: 'choices' | 'text' | 'number' | 'date';
  isMultiple: boolean;
  order: number;
} // fld_
interface Choice {
  id: Id;
  fieldId: Id;
  name: string;
  color: ColorName;
  order: number;
} // cho_
interface Folder {
  id: Id;
  name: string;
  parentId: Id | null;
  order: number;
} // fol_
interface TableView {
  id: Id;
  folderId: Id;
  name: string;
  filter: TableFilter;
  columns: readonly string[];
  layout: TableViewLayout; // sorting and columnWidths
  defaults: ConceptDefaults; // what a concept gets that is made in it, where the filter asks for nothing else
  practiceOrder: 'random' | 'weak';
  order: number;
} // tbv_
interface PracticeResult {
  id: Id;
  conceptId: Id;
  practicedAt: IsoDateTime;
  rating: Rating | null;
  previousRating: Rating | null;
  documentId: Id | null;
  seconds: number | null;
} // res_
interface Relationship {
  /* as before, and */ note: string;
}
```

All new records have `Timestamps`. In the user interface, a `Relationship` is a line, and a `RelationshipType` the kind of a line.

- **In every new space from the beginning,** with fixed ids: the field `fld_type` with the choices `cho_idea`, `cho_wiki`, `cho_question` (not in Life), `cho_template`; the kinds of line that exist today and
  `rlt_asks-about` ("asks about", from the other side "asked in"). `fld_type`, `cho_question` and `cho_template` cannot be deleted. Tech and Life do not share the kinds of line.
- **`values` is merged, undone and restored field by field.** One helper of the domain spreads it into `field:<id>` and back, and merging, undo in the app, undo of AI jobs, restoring earlier values and
  `losesEdit` all use it.
- **Deleting a field or choice** keeps what the concepts have under its id, and everything that reads ignores ids that do not exist. So restoring it brings everything back. Deleting a type sets `typeId`
  to null, as deleting a topic takes it off, and undo brings it back.
- **Deleting a topic:** its concepts get the topic above it, if there is one, and the topics below it move there.
- **Any depth, so circles are possible** when two computers move things. Whatever walks through folders or topics remembers what it has seen, and repairing moves the later one to the top.
- **`practiceCount`, `lastResult`, `practicedAt`** are a summary of the results, as `confidence` was of the reviews, with the same rules: never dated before the one it follows, undo leaves no trace.
- **A result with a `documentId`** has an answer that was written before. It is shown in the history of the concept, and nobody makes new ones.
- **`columns`** are the shown ones, in order. So a new field appears nowhere by itself.

### One filter

`TableFilter` replaces the filters of concepts, questions and boards: `text, topicIds, topicMatch, typeIds, statuses, priorities, results (Rating | 'never'), updated, created, practiced, rules, advanced`.

- `rules` are the simple filters for all other fields, also his own. All of them must match, whatever `advanced` says. It is missing when there is none.
- `topicIds` with "any" also matches every topic below. "none" excludes them as well. A rule about topics in `advanced` does the same.
- `advanced` is what `conditions.ts` has today, but what can be asked comes from a catalog of fields and what each holds, which also has his own ones as `field:<id>`. Ready-made: `topics, type, status,
priority, result, practiced, missed, usedIn, document, drawing, connectedTo, updated, created, words`. Operators: `any, none, empty, filled, equal, more, less, before, after, within`. A group can be
  negated.
- A rule about something that was deleted says nothing, like one that is half chosen.
- Templates are left out unless the filter names the type.
- A result older than 3 months (`FORGOTTEN_AFTER_DAYS = 90`) is "never".
- App and server have the same rules, and a test compares both, as today.

### Drawings

One block `drawing` with a `drawingId` for all three, as today. `DrawingContent.format` is `excalidraw`, `mindmap` or `graph`.

```ts
// src/domain/graph: read, write, edit, words. As src/domain/mindmap does it
interface Graph {
  nodes: GraphNode[];
  arrows: GraphArrow[];
  frames: GraphFrame[];
  hiddenLineIds: Id[];
}
interface GraphNode {
  id: string;
  text: string;
  link?: string;
  isNamed?: boolean;
  note?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: NodeShape;
  color?: ColorName;
  frameId?: string;
}
interface GraphArrow {
  id: string;
  from: string;
  to: string;
  text: string;
  typeId?: Id;
  note?: string;
} // only drawn: at least one end is text
interface GraphFrame {
  id: string;
  title: string;
  color: ColorName;
  x: number;
  y: number;
  width: number;
  height: number;
}
```

- **What a node points to is an address** (`/concepts/<id>`), as in a mindmap and in Excalidraw, so whoever looks for addresses finds it. `isNamed` with the last known title in `text`, as a `Branch` has it:
  the node is called like the concept until he writes words of his own, and keeps the name when the concept is gone.
- Lines are never stored in a graph. It shows every `Relationship` between its concepts that is not in `hiddenLineIds`.
- **Mindmap:** `Branch` and `MapLine` get `note?`. **Excalidraw:** the concept stays the `link` of the element, the note is `customData.note`. The part that reads the scene of Excalidraw moves into the
  domain (`src/domain/excalidraw`), because the conversion needs it.
- **`nodesIn(content)`** in the domain gives `{ id, text, note, conceptId }[]` for all three. The app, backups, conversion and AIs ask this. The server asks with SQL wherever 10 ms would not be enough, and
  a test compares both.
- **An id does not say what it belongs to.** After the conversion, concepts have ids that begin with `cpt_`, `qst_`, `brd_` and `tpl_`. Whoever looks for concepts in texts and drawings accepts any of them, and
  `/questions/<id>`, `/boards/<id>` and `/templates/<id>` that are stored somewhere mean the concept with this id. Nothing that is stored is rewritten for that.
- Two tabs that draw in the same graph at the same time leave two versions to choose from, as in all drawings.

### Notes

- A Markdown string with a limited set: lines, `-`, `1.`, bold, italic, code, links. `src/domain/notes` reads and writes it, and turns it into blocks for "Make it a concept". What it does not know stays
  as plain characters.
- **On words:** the style `note` of `DocText`, also inside of a link and on inline code, which needs a code style of our own, because that of the library excludes all others. It does not grow when
  somebody types at its end. Two pieces next to each other with the same note, which only differ in bold, are one note. Words in a code block cannot have one, the whole block can.
- **On a block:** the property `note` in `props`, merged on its own.
- **For AIs and in Markdown:** `{==words==}{>>note<<}`, and a final `{>>note<<}` for a block. Escaped where somebody has written these signs himself.
- Everything that walks through texts has to keep it: plain text, copying, merging, undo of jobs, history, readable backups, `vocabulary.ts`. For the search and for what undo promises, the words of a note
  are lines of their own.
- Writing one goes through the editor when it is open, so that Ctrl+Z works, and through `changeText` otherwise.
- One component shows and edits all notes (`src/features/notes`): `NoteHost`, mounted once, opened with an anchor, a value and what to do with a new one.

### One step for everything

"Make it a concept" changes records, a text and a drawing, and deleting takes pages and drawings along. So a step of the undo history has records and a **list** of changed contents, not only one text. All
places use the same `makeConcept`.

### A table view on a page

The block `tableView` has its name, filter, columns and layout in its `props` as JSON text. It belongs to the page and its history. It is no record and not in `tableViews`.

### An old version of a page

One step of the server restores the text, and each drawing in it as it was at that time: its newest version until then. The dialog says the date when a drawing is older. Diagrams and notes of boxes in old
versions are unfolded as the conversion does it, so a reader for them stays.

## Who can find what

"Used in" needs what is in texts and drawings, which only the server has. A derived table like `search_texts` notes for each text and drawing which concepts it leads to. `GET …/uses` gives for each concept
the number and whether its page has a knowledge graph, and for some of them the places. The app keeps this beside the store (`src/data/uses.ts`), asks again after saving, and filters and sorts with it. Lines
are counted from memory. The dialog for deleting asks the same route.

## Workspaces and addresses

The statuses of the new spaces follow the rule of the Wiki, the word last, so that the version before never takes them for its own. `docs/redesign` calls them by their names; the user reads Tech and Life.

| Address                          | Shows                                                                                                                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/tech`, `/life`                 | the folder that was open last, else the first one                                                                                                                                                                              |
| `/tech/folders/:id`, `?view=:id` | a folder with its table views                                                                                                                                                                                                  |
| `/tech/concepts/:id`             | the page of a concept. `#…` a block, `?drawing=:id` its drawing in full                                                                                                                                                        |
| `/tech/practice`                 | the running practice                                                                                                                                                                                                           |
| `?peek=…` as today               | a page on the right side                                                                                                                                                                                                       |
| old ones, after S                | `/main`, `/wiki` and no space: Tech. `/draft`: Life. `/questions/:id`, `/boards/:id`, `/templates/:id`: the concept. `…/pages/:id`: the folder. `/topics/:id`: a table filtered by it. Lists and `/revision`: the first folder |

The API has `/tech` and `/life` in front of its paths until S; then the root is Tech. AIs name the workspaces `tech` and `life`, and the old names are understood.

## AI

New tools: `save_folder`, `save_table_view`, `save_field`. `save_concepts` and `save_topic` learn what is new, `record_practice` takes no, partly, good. Until S, they are listed only for the new spaces. After
S, `save_questions`, `save_template`, `save_subpage`, `save_view`, `save_board` and `save_connection_kind` are in `gone.ts` with what to use instead.

- **Status, drawings and lines are refused with a reason.** An AI can make concepts of the type question, but no question block, because that makes a line.
- Deleting a concept may take its lines and drawings along: all of it is in the trash.

## Features

| Folder in `src/features` | What it has                                                                                                                                                            | Instead of                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `tables`                 | folders in the sidebar, tabs, the table and cards, filters, columns, fields and topics                                                                                 | `table-views`, `subpages`, `topics`, tables of the three kinds |
| `concepts`               | the page and the side panel of a concept, its fields, menus, creating, lines, history of results, deleting                                                             | `knowledge`, `questions`, `templates`                          |
| `notes`                  | showing and writing notes                                                                                                                                              | notes of boxes                                                 |
| `drawings`               | the three kinds, each in a folder of its own: `excalidraw`, `mindmap`, `graph`                                                                                         | `boards`, diagrams in `reading`                                |
| `practice`               | the button, practicing, the result                                                                                                                                     | `revision`, attempts                                           |
| the others               | stay, and follow the new records: `documents, reading, graph-canvas, exploration, history, search, settings, ai-activity, account, connect, open-tab, render, welcome` |                                                                |

What is plugged in (a kind of drawing, a block, a way to show a table, an action on a table view, what a field holds, an entry of "+ New", a section of a concept) is registered in one list for each, and
each entry is a folder or file of its own. That is the reason for the redesign, so it has to be true.

## Old data

`src/contract/conversion/` turns the snapshots of main and Wiki into Tech, and that of Draft into Life, as [the model](model.md#what-happens-to-what-is-there) says. It is pure: no new ids, no present time,
the same result each time. It never writes into the old workspaces.

- **Ids stay:** the concept of a question, board or template has the id of that record. New ids are made from old ones (`doc_<id>`, `drw_<id>`, `fol_<id>`, `tbv_<id>`, `res_<id>`, `rel_<question>_<concept>`).
- Topics with the same name in main and Wiki become one. Two records with the same id, such as templates and first views: equal ones are one, else the one of the Wiki gets an id made from both.
- Folders at the beginning, so that everything is where one looks for it: "Knowledge", "Questions" and "Boards" with the saved views they had and the pages as folders in them, and "Wiki" when there were
  any. For somebody who starts new: "Everything", and "Questions".
- A filter that cannot be said any more becomes the nearest one that leaves nothing out.
- The website: the browser reads the old workspaces, converts, and uses the import that is there, which goes on after an interruption, compares, and only then activates (L). The new workspace notes what it
  was converted from, with the revision.

## Packages

F0 is done: the spaces, addresses, registries (`src/features/README.md`, "What is plugged in"), interfaces and `NOT_YET` (`tests/not-yet.ts`). Use them as they are.

| Package                  | Owns                                                                                                                                                                                                              | Needs                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| **F1** Records           | `domain/{entities,transaction,references,operations,undoing}`, `queries/{conditions,table-filter}`, `contract/{schemas,stored,migrations}`, `0022`, `server/{records,shared}`, `data/{merge,revert,transactions}` | –                                |
| **N** Notes              | `domain/notes`, the note of words and blocks through `domain/document`, `features/notes`, what shows notes in `features/documents`, `server/documents/blocks.ts`, readers in `tools/backup/pages`                 | –                                |
| **C** Drawings           | `domain/{graph,mindmap,excalidraw}`, `nodesIn`, `features/{drawings,graph-canvas}`, `DrawingBlock` and `DrawingHost`, `?drawing=`, what the shell has for them. Begins with the domain, because F3 waits for it   | `NoteHost` from N, lines from F1 |
| **U** Uses               | `server/uses`, `data/uses.ts`, which concepts are only used in one place, addresses with any kind of id in `server/mentions` and `data/ids-in.ts`                                                                 | –                                |
| **F3** First conversion  | `contract/conversion`, demo content in Tech and Life, `makeConcept`                                                                                                                                               | F1, N, the domain of C           |
| **A** Tables             | `features/{tables,fields}`, the sidebar, the block `tableView`                                                                                                                                                    | F3, U                            |
| **B** Pages              | `features/{concepts,documents}`, the block `question`, the entries of "+ New", lines on the page                                                                                                                  | F3, N                            |
| **E** Server and AI      | `server/` except what others own, `docs/api.md`, `docs/ai.md`                                                                                                                                                     | F3, U                            |
| **D** Practice, deleting | `features/practice`, the dialog for deleting, results, old versions of a page in the app                                                                                                                          | A, B, E                          |
| **G** Surroundings       | `features/{exploration,history,search,settings,ai-activity,open-tab,welcome,reading}`, the command palette, shortcuts                                                                                             | A, B, E                          |
| **F** Full conversion    | `contract/conversion`, `data/{backup,recovery}`, all backups of earlier versions, `tools/stored/compare`                                                                                                          | F3, formats of B and C           |
| **S** Switch             | removes everything old, addresses, specs, documents, scenarios                                                                                                                                                    | all                              |
| **L** Moving the data    | `tools/release`, history and trash, a rehearsal of going back and forward                                                                                                                                         | S, and the user's word           |

Overlaps: C owns drawings also where they are in a text, N and B the rest of the text. A owns the button "+ New", B registers its entries, also one for each kind of drawing that C offers. The button for practice is
an action on a table view, D registers it. B owns the page of a concept, D adds sections. U says what is used where, D builds the dialog. `fields` is below `tables` and `concepts`, which both use its
editors for fields and topics. The block `tableView` remembers the order of practice as well.

**`NOT_YET`:** tests that compare the app with the tools, and `knip`, may know what is not finished, each entry with the package that finishes it. S empties it.

**`0022_one_model.sql`** is changed only by F1, U (its derived table) and the coordinator, as long as nothing is published. F1 makes a `version-21` example of the old spaces, S the final one.

## No tests for now

The user has decided on 2027-01-01 that the new app is built without running or writing tests, until he has looked at it. Only `npx tsc -b` has to pass, and what was built is opened in a browser once. This
replaces what is said about tests below. Nothing is published before another agent has tested and cleaned up; what every package leaves for that is in [open.md](open.md).

## Rules for everybody

- Read `AGENTS.md`, [model.md](model.md), this page and your task. Then the README of each folder that you change.
- **Nothing leaves this computer:** no push, no pull request, no request to the website, no HaoStudy tools of your own, nothing in port 5180 or `~/.haostudy`. This is more important than what `AGENTS.md` says about
  pushing early. Commit often on your own branch instead.
- Invented data only. Nothing in this repository says who the user is or where his website is.
- Stay in your files. When something outside is missing, ask the coordinator, or build against the interface written here.
- Tests for what is new, in the style that is there. No tests only to raise a number. What is removed takes its tests along.
- The computer is shared by several agents and has crashed from too many tests. Begin everything big with `tools/heavy`, which lets one run at a time for all worktrees: `tools/heavy npm run check`,
  `tools/heavy npx playwright test …`, `tools/heavy npm run build`. Single test files need no lock. `VITEST_MAX_WORKERS=4 E2E_WORKERS=2` always.
- Commit with `--no-verify`, because the hook would run everything each time. Before you report, `tools/heavy npm run check` passes, and the scenarios that belong to your part.
- Look at what you build in a real browser, in both themes and at 1,000 pixels, with the keyboard as well.
- Words in the app are short and plain English, as in [model.md](model.md).
- Report what is done, what is missing, what you have decided yourself, and what others have to know. Honestly: a gap that is named is fine, one that is found later is not.
