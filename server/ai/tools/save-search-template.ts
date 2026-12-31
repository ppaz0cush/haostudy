import { z } from '@hono/zod-openapi';
import {
  isSettingSmall,
  searchDefaultIn,
  searchDefaultSetting,
  searchTemplateSetting,
  searchTemplatesIn,
  type SearchTemplate,
  type Settings,
} from '@/contract';
import {
  createId,
  EMPTY_SEARCH_FILTER,
  isSameSearch,
  isSearchFiltered,
  SEARCH_TYPES,
  SPACES,
  whyNeverFound,
  type SearchFilter,
} from '@/domain';
import { ApiError } from '../../http/errors';
import { changeSettings, readSettings } from '../../settings/settings';
import { edit, type Editor } from '../../shared/edit';
import { requireReferences } from '../../shared/references';
import { withIds } from '../../shared/selection';
import { newTopicSchema } from '../../topics/schema';
import { urlOf } from '../addresses';
import { defineChange } from '../tool';
import { places } from './search';

/** With the names that `search` has for the filters. */
function describe({ filters, ...template }: SearchTemplate, settings: Settings) {
  const { titlesOnly, ...lists } = filters;
  return {
    ...template,
    ...lists,
    titles: titlesOnly ? 'only' : 'yes',
    isDefault: searchDefaultIn(settings, template.workspace)?.id === template.id,
  };
}

/** Those of all workspaces. */
export const describeSearchTemplates = (settings: Settings) =>
  SPACES.flatMap((space) => searchTemplatesIn(settings, space)).map((template) =>
    describe(template, settings),
  );

export const saveSearchTemplateTool = defineChange({
  name: 'save_search_template',
  title: 'Save a search template',
  description: `Creates a template of the search, or changes or deletes one that exists: with \`id\`, only what you send. The user searches with Ctrl+K, and a template is a set of filters with a name that he chooses there with one click, for example "Kafka questions". It has filters, and no words. get_settings lists all of them as \`searchTemplates\`, each with its workspace. Only do this when he asks for it.

A thing is found when it fits all of the filters, and one of the values of each: it is filed under one of the topics, is on one of the boards, and was put on one of the pages. At least one filter has to be there. A list replaces the one from before, so send all of it; an empty one takes the filter away. To find something with a template, call search with the same filters.

This is neither what a text starts with (save_template) nor a tab above a table (save_view). The user finds his templates in the search, and on the page /settings/search.`,
  effect: 'changes',
  input: z.strictObject({
    id: z.string().optional().meta({ description: 'Of the one to change. None: it is a new one' }),
    name: newTopicSchema.shape.name
      .optional()
      .meta({ description: 'Short, such as "Kafka questions". A new one needs it' }),
    types: z.array(z.enum(SEARCH_TYPES)).optional().meta({
      description:
        'Only these kinds. A subpage is a page of the user, which only has a name. Draft has no questions, and the Wiki has neither questions nor boards',
    }),
    ...places,
    titles: z.enum(['yes', 'only']).optional().meta({
      description: 'only: looks at titles and names. yes: at texts as well',
    }),
    order: z.number().optional().meta({
      description:
        'The place among the templates, lowest first. Decimals are fine, so 2.5 puts it between 2 and 3',
    }),
    isDefault: z.boolean().optional().meta({
      description:
        'true: the search begins with this one each time. false: it begins with everything. Only one of a workspace can be it',
    }),
    delete: z.boolean().optional().meta({
      description:
        'true: deletes the one with this id. It is not in the trash, but undo_ai_job brings it back',
    }),
  }),
  covers: [],
  async run({ editor, origin, space }, { id: asked, delete: isDeleted, ...given }) {
    const settings = await readSettings(editor.db);
    const templates = searchTemplatesIn(settings, space);
    const before = templates.find(({ id }) => id === asked);
    if (asked !== undefined && !before) {
      throw new ApiError(
        'not_found',
        `There is no search template "${asked}". get_settings lists all of them`,
      );
    }
    if (isDeleted) {
      if (!before) throw new ApiError('bad_request', 'id: which search template is to be deleted?');
      await changeSettings(editor, { [searchTemplateSetting(before.id)]: null });
      return { deleted: describe(before, settings) };
    }

    const name = given.name ?? before?.name;
    if (!name) throw new ApiError('bad_request', 'name: a new search template needs one');
    const filters = filtersOf(given, before?.filters);
    if (!isSearchFiltered(filters)) {
      throw new ApiError('bad_request', 'A search template needs at least one filter');
    }
    const problem = whyNeverFound(space, filters);
    if (problem) throw new ApiError('bad_request', `types: ${problem}`);
    await requireThere(editor, filters, before?.filters);

    // An AI that did not get the answer asks for the same once more.
    const existing =
      before ?? templates.find((it) => it.name === name && isSameSearch(it.filters, filters));
    const template: SearchTemplate = {
      id: existing?.id ?? createId('sea'),
      name,
      workspace: space,
      order: given.order ?? existing?.order ?? (templates.at(-1)?.order ?? 0) + 1,
      filters,
    };
    const { id, ...value } = template;
    if (!isSettingSmall(value)) {
      throw new ApiError('too_large', 'That is too much for a search template. Send fewer ids');
    }
    const first = searchDefaultSetting(space);
    const news: Settings = {
      [searchTemplateSetting(id)]: value,
      ...(given.isDefault === true && { [first]: id }),
      ...(given.isDefault === false && settings[first] === id && { [first]: null }),
    };
    await changeSettings(editor, news);
    return {
      ...describe(template, { ...settings, ...news }),
      url: urlOf({ origin, space }, '/settings/search'),
    };
  },
});

type Given = Partial<Omit<SearchFilter, 'titlesOnly'>> & { titles?: 'yes' | 'only' | undefined };

const filtersOf = (given: Given, before = EMPTY_SEARCH_FILTER): SearchFilter => ({
  types: given.types ?? before.types,
  boardIds: given.boardIds ?? before.boardIds,
  topicIds: given.topicIds ?? before.topicIds,
  subpageIds: given.subpageIds ?? before.subpageIds,
  titlesOnly: given.titles ? given.titles === 'only' : before.titlesOnly,
});

/** What a template names has to exist when it is added. What was deleted since may stay in it. */
async function requireThere(
  editor: Editor,
  filters: SearchFilter,
  before = EMPTY_SEARCH_FILTER,
): Promise<void> {
  const added = (['boardIds', 'topicIds', 'subpageIds'] as const).map((name) => ({
    name,
    table: TABLES[name],
    ids: filters[name].filter((id) => !before[name].includes(id)),
  }));
  await edit(editor, {
    load: added.map(({ table, ids }) => withIds(table, ids)),
    change: (copy) => {
      for (const { name, table, ids } of added) requireReferences(copy, table, name, ids);
      return {};
    },
  });
}
const TABLES = { boardIds: 'boards', topicIds: 'topics', subpageIds: 'subpages' } as const;
