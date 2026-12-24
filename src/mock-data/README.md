# Demo content

Realistic sample data for evaluating the app. `generate.ts` turns the files in `content/` into a
workspace; nothing here is used once the user works with their own data.

| File                     | Contains                                                                  |
| ------------------------ | ------------------------------------------------------------------------- |
| `content/catalog.yaml`   | Topics, relationship types, every concept key and title. Keys become ids. |
| `content/topics/*.yaml`  | One file per topic: concept details, documents and questions.             |
| `content/relations.yaml` | All relations, grouped by topic: `source > type > target, target`.        |
| `content/boards.yaml`    | Boards and which concepts are grouped on them.                            |
| `content/images/*.svg`   | Diagrams, used in documents as `![caption](asset:file-name)`.             |

Check content with `npx vitest run src/mock-data/content.test.ts` (add `-t "topic redis"` for one
topic). The test reports every problem it finds, including wording that is reused between entries: content
must be written, not generated from templates.

## Topic file

```yaml
fundamentals: [cache-aside, cache-invalidation] # reading order; each needs a doc
concepts:
  cache-aside:
    description: The application checks the cache first and fills it from the database after a miss.
    status: solid # not-started | learning | needs-review | solid
    priority: high # high | medium | low
    links:
      - {
          title: Azure Architecture Center,
          url: https://learn.microsoft.com/azure/architecture/patterns/cache-aside,
        }
    doc: |
      Opening paragraph that explains the idea in plain words.

      ## How it works

      1. Read the key from the cache.
      2. On a miss, load from the database and **write it back with a TTL**.
questions:
  - q: Why do most teams delete a cache entry on write instead of updating it?
    concepts: [cache-aside, cache-invalidation]
    difficulty: medium
    priority: high
    answer: |
      Markdown answer.
```

Supported Markdown: `##`/`###` headings, paragraphs, nested bullet/numbered/check lists, tables,
fenced code with a language, quotes, images, dividers, bold, italic, strikethrough, inline code, links.
