import {
  asksForTemplates,
  forgottenSince,
  meaningOf,
  rulesOf,
  type Choice,
  type Field,
  type FilterQuestion,
  type Id,
  type Meaning,
  type TableFilter,
  type Topic,
} from '@/domain';
import { prepareTexts } from '../search/texts';
import { hasDrawing, USE_COUNTS } from '../uses/places';
import { bringUpToDate } from '../uses/table';
import { dayAt, isWithin } from './dates';
import { read } from './read';
import {
  allOf,
  CURRENT_WORKSPACE,
  isOneOf,
  refersTo,
  withIds,
  type Condition,
} from './selection';

interface Options {
  /** Where the user is. */
  timeZone: string;
  now?: number;
}

/** What the user has made, which a filter can name. */
export interface KnownRecords {
  fields: ReadonlyMap<Id, Field>;
  choices: ReadonlyMap<Id, Choice>;
  topics: ReadonlyMap<Id, Topic>;
}

/** A condition for the row `t` of a concept. */
export interface TableMatch {
  condition: Condition;
  /** What has to stand in front of the statement with the condition, in the same batch. */
  before: readonly D1PreparedStatement[];
  /** False while something is left out, because texts are still being prepared. It has to be passed on. */
  isComplete: boolean;
}

/** What `filterTable` says in the app, for what meets all of these filters. Both are made of `meaningOf`, so only the single questions are written twice. */
export async function matchesTable(
  db: D1Database,
  filters: readonly TableFilter[],
  records: KnownRecords,
  { timeZone, now = Date.now() }: Options,
): Promise<TableMatch> {
  const named = filters
    .flatMap(rulesOf)
    .flatMap(({ field, value }) => (field === 'connectedTo' ? value.map(String) : []));
  const { concepts } =
    named.length > 0 ? await read(db, { concepts: withIds('concepts', named) }) : { concepts: [] };
  const known = { ...records, concepts: new Set(concepts.map(({ id }) => id)) };
  const today = dayAt(now, timeZone);
  const wantsTemplates = filters.some(asksForTemplates);
  const meaning = { all: filters.map((it) => meaningOf(it, known, today, wantsTemplates)) };
  const asked = questionsIn(meaning);
  const asksWords = asked.some(({ ask }) => ask === 'contains');
  const asksUses = asked.some(({ field: { name } }) => name === 'usedIn' || name === 'drawing');
  return {
    condition: toSql(meaning, { timeZone, now, choices: records.choices }),
    before: asksUses ? bringUpToDate(db) : [],
    isComplete: !asksWords || (await prepareTexts(db)),
  };
}

/** How well the user knew the concept `t`, or “never” when that is too long ago. Its value is `forgottenSince`. */
export const RESULT = `iif(t.last_result IS NOT NULL AND t.practiced_at > ?, t.last_result, 'never')`;

const questionsIn = (meaning: Meaning): FilterQuestion[] => {
  if ('not' in meaning) return questionsIn(meaning.not);
  if ('all' in meaning) return meaning.all.flatMap(questionsIn);
  return 'some' in meaning ? meaning.some.flatMap(questionsIn) : [meaning];
};

interface Context {
  timeZone: string;
  now: number;
  choices: ReadonlyMap<Id, Choice>;
}

function toSql(meaning: Meaning, context: Context): Condition {
  if ('not' in meaning) {
    const { sql, values } = toSql(meaning.not, context);
    return { sql: `NOT (${sql})`, values };
  }
  if ('all' in meaning) return allOf(meaning.all.map((part) => toSql(part, context)));
  if ('some' in meaning) {
    const parts = meaning.some.map((part) => toSql(part, context));
    return {
      sql: parts.map(({ sql }) => `(${sql})`).join(' OR '),
      values: parts.flatMap(({ values }) => values),
    };
  }
  // A question about nothing is answered with "no", and not with NULL, which would stay NULL after a NOT.
  const { sql, values } = answer(meaning, context);
  return { sql: `(${sql}) IS TRUE`, values };
}

/** A text in SQL. The ids of fields could be anything, and a statement takes only 100 values. */
const quoted = (text: string): string => `'${text.replaceAll("'", "''")}'`;
const is = (sql: string, ...values: (string | number)[]): Condition => ({ sql, values });

const COLUMNS: Readonly<Record<string, string>> = {
  type: 't.type_id',
  status: 't.status',
  priority: 't.priority',
  updated: 't.updated_at',
  created: 't.created_at',
  practiced: 't.practiced_at',
};
const IS_DAY = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
const HAS_LINES = `(EXISTS (SELECT 1 FROM relationships r WHERE r.workspace_id = t.workspace_id AND r.source_id = t.id)
  OR EXISTS (SELECT 1 FROM relationships r WHERE r.workspace_id = t.workspace_id AND r.target_id = t.id))`;

function answer(question: FilterQuestion, context: Context): Condition {
  const { name, own } = question.field;
  const column = COLUMNS[name];
  /** The value of a field of the user, and as what JSON knows it. */
  const value = own && `(t.field_values ->> ${quoted(own.id)})`;
  const kind = own && `json_type(t.field_values -> ${quoted(own.id)})`;
  const isOwnDay = `${kind} = 'text' AND ${value} GLOB '${IS_DAY}'`;
  const isOwnNumber = `${kind} IN ('integer', 'real')`;

  switch (question.ask) {
    case 'has': {
      const { values } = question;
      if (own) {
        const chosen = isOneOf('v.value', values);
        return is(
          `${kind} = 'array' AND EXISTS (SELECT 1 FROM json_each(t.field_values -> ${quoted(own.id)}) v WHERE ${chosen.sql})`,
          ...chosen.values,
        );
      }
      if (name === 'topics') return refersTo('concepts', 'topicIds', values);
      if (name === 'connectedTo') return isConnectedTo(values);
      if (name === 'result') {
        const among = isOneOf(RESULT, values);
        return is(among.sql, forgottenSince(context.now), ...among.values);
      }
      return isOneOf(column!, values);
    }
    case 'filled': {
      if (own?.holds === 'choices') {
        const existing = [...context.choices.values()].filter(({ fieldId }) => fieldId === own.id);
        return answer(
          { ask: 'has', field: question.field, values: existing.map(({ id }) => id) },
          context,
        );
      }
      if (own) {
        if (own.holds === 'date') return is(isOwnDay);
        return is(own.holds === 'number' ? isOwnNumber : `${kind} = 'text' AND ${value} <> ''`);
      }
      switch (name) {
        case 'topics':
          return is(
            `EXISTS (SELECT 1 FROM concept_topics l WHERE l.workspace_id = t.workspace_id AND l.concept_id = t.id)`,
          );
        case 'type':
          return isOneOf(column!, [...context.choices.keys()]);
        case 'practiced':
          return is(`${column} IS NOT NULL`);
        case 'missed':
          return is(`t.missed <> ''`);
        case 'connectedTo':
          return is(HAS_LINES);
        case 'drawing':
          return hasDrawing();
        default:
          return is('t.document_id IS NOT NULL');
      }
    }
    case 'contains': {
      const text = name === 'words' ? 's.title' : `s.fields ->> ${quoted(own?.id ?? name)}`;
      return is(
        `EXISTS (SELECT 1 FROM search_texts s WHERE s.workspace_id = ${CURRENT_WORKSPACE}
          AND s.table_name = 'concepts' AND s.record_id = t.id AND ${text} IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM json_each(?) w WHERE instr(${text}, w.value) = 0))`,
        JSON.stringify(question.words),
      );
    }
    case 'days': {
      const { from, to } = question;
      if (!own) {
        const dates = isWithin(column!, { type: 'between', from, to }, context.timeZone);
        return allOf([is(`${column} IS NOT NULL`), ...dates]);
      }
      return allOf([
        is(isOwnDay),
        ...(from ? [is(`${value} >= ?`, from)] : []),
        ...(to ? [is(`${value} <= ?`, to)] : []),
      ]);
    }
    default: {
      const sign = { equal: '=', more: '>', less: '<' }[question.ask];
      if (own) return is(`${isOwnNumber} AND ${value} ${sign} ?`, question.number);
      return isUsed(sign, question.number);
    }
  }
}

/** What is used nowhere has no row in `USE_COUNTS`. */
function isUsed(sign: string, number: number): Condition {
  const counts = `SELECT concept_id FROM (${USE_COUNTS})`;
  return is(
    `t.id IN (${counts} WHERE number ${sign} ?) OR (0 ${sign} ? AND t.id NOT IN (${counts}))`,
    number,
    number,
  );
}

/** At either end of a line with one of these. */
function isConnectedTo(ids: readonly Id[]): Condition {
  const [from, to] = [isOneOf('r.source_id', ids), isOneOf('r.target_id', ids)];
  const lines = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND`;
  return is(
    `t.id IN (SELECT r.target_id ${lines} ${from.sql} UNION ALL SELECT r.source_id ${lines} ${to.sql})`,
    ...from.values,
    ...to.values,
  );
}
