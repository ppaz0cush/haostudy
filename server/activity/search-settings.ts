import {
  isSearchSetting,
  isSearchTemplate,
  readSearchTemplate,
  searchTemplateSetting,
  type TableName,
} from '@/contract';
import { EMPTY_SEARCH_FILTER, type Id } from '@/domain';

/** What the ids in the settings of the search are about. */
export const SEARCH_LINKS: readonly (readonly [field: string, target: TableName | 'settings'])[] = [
  ['boardIds', 'boards'],
  ['topicIds', 'topics'],
  ['subpageIds', 'subpages'],
  ['template', 'settings'],
];

/** A setting before and after a change. A template of the search is told field by field, like a record; everything else is one value. */
export function fieldsOfSetting(name: string, before: unknown, after: unknown) {
  if (!isSearchSetting(name)) return { before: { value: before }, after: { value: after } };
  if (!isSearchTemplate(name)) {
    const templateOf = (id: unknown) => (id ? searchTemplateSetting(String(id)) : '');
    return { before: { template: templateOf(before) }, after: { template: templateOf(after) } };
  }
  const [had, has] = [before, after].map((value) => readSearchTemplate(name, value));
  const isMoved = had && has && had.order !== has.order;
  return {
    before: {
      name: had?.name,
      ...(had?.filters ?? EMPTY_SEARCH_FILTER),
      ...(isMoved && { order: had.order }),
    },
    after: {
      name: has?.name,
      ...(has?.filters ?? EMPTY_SEARCH_FILTER),
      ...(isMoved && { order: has.order }),
    },
  };
}

/** How the templates of the search among these settings are called. A deleted one is missing. */
export async function nameSearchTemplates(
  db: D1Database,
  settings: readonly Id[],
): Promise<ReadonlyMap<Id, string>> {
  const wanted = settings.filter(isSearchTemplate);
  if (wanted.length === 0) return new Map();
  const { results } = await db
    .prepare('SELECT name, value FROM settings WHERE name IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(wanted))
    .all<{ name: string; value: string }>();
  return new Map(
    results.flatMap(({ name, value }) => {
      const template = readSearchTemplate(name, JSON.parse(value));
      return template ? [[name, template.name] as const] : [];
    }),
  );
}
