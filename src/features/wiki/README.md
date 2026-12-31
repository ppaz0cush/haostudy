# Wiki

The screens of the third workspace: texts with diagrams that have layers, on pages as in Knowledge. The app calls one of them a wiki, the code an
article, because the workspace is called Wiki as well.

**This is a trial.** What is written is only kept in the browser (`src/data/wiki`), so that the screens can be tried and changed before
anything is built for them on the server. It must not be merged like this.

| File                                                   | What                                                                                                                                                                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TemplateList`, `TrialNotice`                          | What the sidebar shows below the pages                                                                                                                                                                                                     |
| `ArticlesPage`, `article-table`, `article-table-store` | The table of the Wiki and of each page in it, with saved views. Pages and views are those of `features/subpages` and `features/table-views`; in the trial they have the kind of Knowledge (`SCOPE`), because the server knows no other yet |
| `ArticlePage`                                          | One article. The address says what is shown, so back and forward work everywhere                                                                                                                                                           |
| `ArticleView`                                          | Outline, text and diagram beside each other, at most two of them. The text stays when it is hidden, for undo                                                                                                                               |
| `Outline`, `section-actions`                           | The headings with their diagrams, which are also changed here. They have no numbers of their own: the user writes what he wants                                                                                                            |
| `template-actions`, `copy-article`                     | Templates of whole articles. A template is an article itself (`isTemplate`), with everything in it, and is only not among the others (`withoutTemplates`). Templates of texts are in `features/templates`                                  |
| `Modes`                                                | The two choices for every article: View or Edit, and only the chosen section (the editor hides the rest itself, `shown-part` in `features/documents`)                                                                                      |
| `DiagramPane`, `LayerTabs`, `diagram-actions`          | A diagram with its layers                                                                                                                                                                                                                  |
| `BoxBar`, `BoxNotePanel`                               | What a box is about                                                                                                                                                                                                                        |
| `NotePage`                                             | Leads from the address of a note to its article                                                                                                                                                                                            |
| `article-actions`, `article-menu`                      | Everything that can be done with an article                                                                                                                                                                                                |
| `wiki-view`                                            | What is remembered on this computer: folds, widths, zoom, filters                                                                                                                                                                          |

The rules are in `src/domain/wiki`. The block that shows a diagram within a text is in
`features/documents`, because the editor has to know it.
