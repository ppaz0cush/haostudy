# 0025 Everything is a concept

_Replaces 0018 (Draft), 0021 (shared kinds of connection) and 0022 (the Wiki, diagrams beside a text), which are in Git as of `2cc90536^`._

**Context.** Until January 2027 there were three workspaces and a record of its own for every kind of thing: concepts, questions with reviews and attempts, boards with nodes and frames, templates, pages in the sidebar and saved views. Each had its own table, page, filter, menu and tool for AIs. What the user
wished for nearly always had to be built several times, and he could not explain the app to himself any more. On 2027-01-01 he decided [how it has to be](../model.md).

**Decision.**

- _One root._ A question, a wiki and a template are concepts of a type. A concept has one page, and everything that is drawn is on one. Folders and table views only find concepts and hold none.
- _A new fact is a field, a new kind of thing is a type,_ both made by him without code. Everything else that can be added plugs into one of a few lists ([features](../../src/features/README.md#what-is-plugged-in)) and can be taken away again.
- _A node is text first._ It becomes a concept only when he says so, so his lists stay clean. A line between two concepts is one record that every graph shows, and only he makes one.
- _Two workspaces, Tech and Life,_ with the same code and one set of routes. A workspace is one row in `workspaces`, and the address decides which one a page shows, so going to the other one loads anew and nothing in memory can belong to both. They share nothing but the kinds of line ([0026](0026-shared-kinds.md)). Life has no practice.
- _A new database with one migration,_ and nothing in the app or its tools reads old data. He wanted to copy by hand from an export at first. Since 2027-01-02, a program outside of the repository moves his notes once ([a new database](../deployment.md#a-new-database)).

**Considered**

- _Converting the old data._ It was designed and begun. Every rule that guessed what he meant would have made things that he has to clean up, and a reader for the old shapes would have stayed for ever.
- _Old and new side by side until he has moved._ That was so for a day. Each shared part had to work for five workspaces, with a question at every difference.
- _Fields that point to concepts, formulas, views as cards, a table view as a block._ Left out until he misses them.

**Consequences**

- His own values are JSON in the concept and not columns, so a filter for them reads all concepts of a workspace. That is enough for some ten thousand.
- The names `Relationship` and `relationships` stay in the code for what he calls a line.
- [Going back](../deployment.md#going-back) ends at this version, because the app before has another database. Backups open for good [from version 22 on](../database.md).
