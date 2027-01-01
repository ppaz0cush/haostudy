import { SPACES } from '@/domain';

/*
 * SQL that finds links in stored JSON. Only the database takes texts and drawings apart: a request may compute for 10 ms, and a drawing can have a megabyte.
 */

/** What is no part of an id ends it. */
const ID_SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
/** The beginning of a text, as long as it has nothing but these signs. */
const startOf = (text: string, signs: string): string =>
  `substr(${text}, 1, length(${text}) - length(ltrim(${text}, '${signs}')))`;
export const idAtStart = (text: string): string => startOf(text, ID_SIGNS);

/** JSON writes these two signs with a backslash and a number, so nothing that is stored has them as they are. */
const START = 'char(1)';
const END = 'char(2)';

/**
 * The texts that properties called `name` have anywhere in some JSON, in their order: a row for each, whose `value` begins with it (`firstText`), and before them one that
 * is none. `json_tree` would read a row for everything that is in there. Once each backslash is gone together with the sign after it that it is about, every quotation mark begins or ends a text.
 */
const textsCalled = (name: string, json: string): string => {
  const quoted = String.raw`replace(replace(${json}, '\\', ' '), '\"', ' ')`;
  const marked = String.raw`replace(replace(replace(${quoted}, '"${name}":"', ${START}), '\', ' '), '"', ${END})`;
  return `json_each('["' || replace(${marked}, ${START}, '","') || '"]')`;
};
const firstText = (value: string): string => `substr(${value}, 1, instr(${value}, ${END}) - 1)`;

/**
 * The links in a note, which is Markdown with `[words](address)` or only the address, and is passed on as JSON. Here as well, the first row is none. What follows a question mark or a
 * number sign does not matter, so an address ends before it, as in `concept-links.ts` of the domain.
 */
const linksOfNote = (json: string): string =>
  `json_each('[' || replace(replace(${json}, '](', '","'), 'http', '","http') || ']')`;
const addressOf = (link: string): string => `rtrim(${startOf(link, `${ID_SIGNS}./:%`)}, '.:')`;

const inList = (names: readonly string[]): string => names.map((name) => `'/${name}'`).join(', ');
const firstPart = (path: string): string =>
  `substr(${path}, 1, instr(substr(${path}, 2), '/'))`;

/**
 * What `conceptOfLink` says in the domain: the concept that an address means, whatever it was before, and whichever website and workspace are in front. Null for every other address.
 */
export const conceptAt = (address: string): string => `(
  SELECT iif(id <> '' AND substr(rest, length(id) + 1, 1) IN ('', '?', '#'), id, NULL) FROM (
    SELECT rest, ${idAtStart('rest')} AS id FROM (
      SELECT substr(path, length(kind) + 2) AS rest FROM (
        SELECT path, ${firstPart('path')} AS kind FROM (
          SELECT iif(${firstPart('path')} IN (${inList(SPACES)}), substr(path, length(${firstPart('path')}) + 1), path) AS path FROM (
            SELECT CASE
              WHEN address GLOB 'http://[^/]*/*' THEN substr(address, 7 + instr(substr(address, 8), '/'))
              WHEN address GLOB 'https://[^/]*/*' THEN substr(address, 8 + instr(substr(address, 9), '/'))
              ELSE address END AS path
            FROM (SELECT ${address} AS address)
          )
        )
      ) WHERE kind IN (${inList(['concepts', 'questions', 'boards', 'templates'])})
    )
  )
)`;

/**
 * The concepts to which some JSON leads, each of them once, as JSON: by an address in a property called `name`, and by the links in its notes. The same as `conceptLinksIn` and
 * `conceptsOnDrawing` in the domain.
 */
export const conceptsIn = (json: string, name: 'href' | 'link'): string => `(
  SELECT json_group_array(DISTINCT id) FROM (
    SELECT ${conceptAt(firstText('t.value'))} AS id FROM ${textsCalled(name, json)} t WHERE t.key > 0
    UNION ALL
    SELECT ${conceptAt(addressOf('l.value'))} FROM ${textsCalled('note', json)} n
    CROSS JOIN ${linksOfNote(`'"' || ${firstText('n.value')} || '"'`)} l WHERE n.key > 0 AND l.key > 0
  ) WHERE id IS NOT NULL
)`;

/** The drawings that a text shows, each of them once, as JSON. */
export const drawingsIn = (json: string): string => `(
  SELECT json_group_array(DISTINCT id) FROM (
    SELECT ${firstText('t.value')} AS id FROM ${textsCalled('drawingId', json)} t WHERE t.key > 0
  ) WHERE id <> ''
)`;

/** Whether a single note has a link to this concept. */
export const noteLeadsTo = (note: string, conceptId: string): string =>
  `EXISTS (SELECT 1 FROM ${linksOfNote(`json_quote(${note})`)} l
    WHERE l.key > 0 AND ${conceptAt(addressOf('l.value'))} = ${conceptId})`;
