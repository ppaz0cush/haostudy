import type { CollectionName, Id, Leading } from '@/domain';
import { DRAWINGS_OF_LIVING, TEXTS_OF_LIVING } from '../history/deleted';
import { DRAWING_IDS } from '../search/waiting';
import { idAtStart } from '../uses/links';

/** What a text or drawing belongs to. A new kind of text needs a place here, and says so in the test. */
export const OWNERS: Partial<Record<CollectionName, Leading['type']>> = {
  boards: 'board',
  concepts: 'text',
  questions: 'answer',
  attempts: 'attempt',
  templates: 'template',
  practiceResults: 'attempt',
};

/** How the id of a concept can begin. In Tech and Life, one that was a question, a board or a template has kept its id. */
const BEGINNINGS = ['cpt_', 'qst_', 'brd_', 'tpl_'];
const hasId = (text: string) =>
  `(${BEGINNINGS.map((beginning) => `instr(${text}, '${beginning}')`).join(' + ')} > 0)`;

/**
 * Which of the concepts in ?2 a text names, as JSON. Their ids are cut out, because taking all texts apart needs far more time: as an array that begins anew
 * with everything that looks like the beginning of an id. Everything that looks like an id counts, also one that is no link, because in doubt a concept is needed.
 */
const conceptsIn = (text: string) => `(
  SELECT json_group_array(DISTINCT id) FROM (
    SELECT ${idAtStart('value')} AS id
    FROM json_each('["' || ${BEGINNINGS.reduce(
      (json, beginning) => `replace(${json}, '${beginning}', '","${beginning}')`,
      `replace(replace(${text}, '\\', ' '), '"', ' ')`,
    )} || '"]') WHERE key > 0
  ) WHERE id IN (SELECT value FROM json_each(?2)))`;

/** Each text is read once, for its links and for the drawings that it shows. */
const LEADING = `
  WITH texts AS MATERIALIZED (
    SELECT o.owner_table, o.owner_id, ${DRAWING_IDS} AS drawing_ids,
      CASE WHEN ${hasId('d.blocks')} THEN ${conceptsIn('d.blocks')} END AS concept_ids
    FROM (${TEXTS_OF_LIVING}) o CROSS JOIN documents d ON d.workspace_id = ?1 AND d.id = o.id
    WHERE ${hasId('d.blocks')} OR instr(d.blocks, 'drawingId') > 0
  ), drawn AS (
    ${DRAWINGS_OF_LIVING}
    UNION ALL SELECT part.value, owner_table, owner_id FROM texts CROSS JOIN json_each(drawing_ids) part
  ), found AS (
    SELECT owner_table, owner_id, concept_ids FROM texts
    UNION ALL SELECT o.owner_table, o.owner_id, ${conceptsIn('(d.content || d.conflicts)')}
    FROM drawn o CROSS JOIN drawings d ON d.workspace_id = ?1 AND d.id = o.id
    WHERE ${hasId('(d.content || d.conflicts)')}
  )
  SELECT owner_table AS owner, owner_id AS id, concept_ids AS conceptIds FROM found
  WHERE json_array_length(concept_ids) > 0`;

/**
 * What leads to these concepts: the texts and drawings of everything that exists, the drawings that these texts show, and each version of a drawing between
 * which nobody has chosen yet.
 */
export const prepareLeading = (
  db: D1Database,
  workspaceId: string,
  conceptIds: readonly Id[],
): D1PreparedStatement => db.prepare(LEADING).bind(workspaceId, JSON.stringify(conceptIds));

export function parseLeading(result: D1Result | undefined): Leading[] {
  const rows = (result?.results ?? []) as { owner: CollectionName; id: Id; conceptIds: string }[];
  return rows.map(({ owner, id, conceptIds }) => ({
    type: OWNERS[owner]!,
    id,
    conceptIds: JSON.parse(conceptIds) as Id[],
  }));
}
