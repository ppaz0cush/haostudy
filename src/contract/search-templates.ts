import { z } from 'zod';
import {
  isSearchFiltered,
  SEARCH_TYPES,
  SPACES,
  whyNeverFound,
  type Id,
  type SearchFilter,
  type Space,
} from '@/domain';
import type { Settings } from './api';

/**
 * Filters of the search that the user has saved under a name. Each template is a setting of its own, and so is the one that a workspace begins with: the last change of a
 * setting counts, so a list of all templates would lose those that another computer has added.
 */
export interface SearchTemplate extends Omit<z.infer<typeof searchTemplateSchema>, 'filters'> {
  id: Id;
  filters: SearchFilter;
}

const TEMPLATE = 'search-templates.';
const DEFAULT = 'search-default.';

export const searchTemplateSetting = (id: Id): string => TEMPLATE + id;
export const searchDefaultSetting = (space: Space): string => DEFAULT + space;
export const isSearchTemplate = (name: string): boolean => name.startsWith(TEMPLATE);
export const isSearchSetting = (name: string): boolean =>
  isSearchTemplate(name) || name.startsWith(DEFAULT);

const ids = z.array(z.string().min(1));

/**
 * Nothing in it is optional, and nothing else is accepted: a template with a filter that this version does not know would find more than it promises. It stays stored
 * as it is, and this version does not show it.
 */
const searchTemplateSchema = z
  .strictObject({
    name: z.string().regex(/\S/),
    /** Boards, topics and pages are only in one of them. */
    workspace: z.enum(SPACES),
    order: z.number(),
    filters: z.strictObject({
      types: z.array(z.enum(SEARCH_TYPES)),
      boardIds: ids,
      topicIds: ids,
      subpageIds: ids,
      titlesOnly: z.boolean(),
    } satisfies Record<keyof SearchFilter, z.ZodType>),
  })
  // The app offers neither.
  .refine(({ filters }) => isSearchFiltered(filters))
  .refine(({ workspace, filters }) => whyNeverFound(workspace, filters) === null);

/** What a setting says. Null when it is none, was deleted, or is from a version that knows more. */
export function readSearchTemplate(name: string, value: unknown): SearchTemplate | null {
  const template = isSearchTemplate(name) ? searchTemplateSchema.safeParse(value) : null;
  return template?.success ? { ...template.data, id: name.slice(TEMPLATE.length) } : null;
}

/** Those of a workspace, in their order. */
export const searchTemplatesIn = (settings: Settings, space: Space): SearchTemplate[] =>
  Object.entries(settings)
    .flatMap(([name, value]) => readSearchTemplate(name, value) ?? [])
    .filter(({ workspace }) => workspace === space)
    .toSorted(
      (a, b) => a.order - b.order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );

/** What the search of a workspace begins with. Null when it finds everything, also when the template was deleted. */
export const searchDefaultIn = (settings: Settings, space: Space): SearchTemplate | null =>
  searchTemplatesIn(settings, space).find(
    ({ id }) => id === settings[searchDefaultSetting(space)],
  ) ?? null;
