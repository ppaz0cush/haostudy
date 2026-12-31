import type { StoreApi } from 'zustand';
import {
  isSettingSmall,
  readSearchTemplate,
  searchDefaultIn,
  searchDefaultSetting,
  searchTemplateSetting,
  searchTemplatesIn,
  type SearchTemplate,
  type Settings,
} from '@/contract';
import { moveBy, type Id } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

export type { SearchTemplate } from '@/contract';

/**
 * The templates of the search and what it begins with, by the names of their settings and exactly as they are stored. They are only checked when somebody reads
 * them, so that this version neither loses nor changes what a later one has written. Null is one that was deleted.
 */
const useStored = createPersistedStore<{ settings: Settings }>(
  'search-templates',
  { settings: z.record(z.string(), z.unknown()).catch({}) },
  { isShared: true },
);

/** For `settings.ts`: a store with a key for each of them. */
export const SEARCH_SETTINGS: Pick<
  StoreApi<Settings>,
  'getState' | 'getInitialState' | 'setState' | 'subscribe'
> = {
  getState: () => useStored.getState().settings,
  getInitialState: () => useStored.getInitialState().settings,
  setState: (news) =>
    useStored.setState(({ settings }) => ({ settings: { ...settings, ...(news as Settings) } })),
  subscribe: (listener) =>
    useStored.subscribe((state, before) => listener(state.settings, before.settings)),
};
const change = (settings: Settings) => SEARCH_SETTINGS.setState(settings);

/** Those of this workspace, in their order. */
export const useSearchTemplates = (): readonly SearchTemplate[] => {
  const settings = useStored((state) => state.settings);
  return searchTemplatesIn(settings, SPACE);
};

/** What the search begins with. Null when it finds everything. */
export const useSearchDefault = (): SearchTemplate | null => {
  const settings = useStored((state) => state.settings);
  return searchDefaultIn(settings, SPACE);
};
export const readSearchDefault = (): SearchTemplate | null =>
  searchDefaultIn(SEARCH_SETTINGS.getState(), SPACE);

const listTemplates = () => searchTemplatesIn(SEARCH_SETTINGS.getState(), SPACE);

/** Returns false, and stores nothing, when it has more in it than a setting can have. */
export function saveSearchTemplate(template: Pick<SearchTemplate, 'id' | 'name' | 'filters'>) {
  const { id, name, filters } = template;
  const setting = searchTemplateSetting(id);
  const before = readSearchTemplate(setting, SEARCH_SETTINGS.getState()[setting]);
  const order = before?.order ?? (listTemplates().at(-1)?.order ?? 0) + 1;
  const value = { name, workspace: SPACE, order, filters } satisfies Omit<SearchTemplate, 'id'>;
  if (!isSettingSmall(value)) return false;
  change({ [setting]: value });
  return true;
}

/** Returns what brings it back. The search begins with everything meanwhile, if it was the one to begin with. */
export function deleteSearchTemplate(id: Id): () => void {
  const setting = searchTemplateSetting(id);
  const before = SEARCH_SETTINGS.getState()[setting];
  change({ [setting]: null });
  return () => change({ [setting]: before });
}

/** One place up or down. Only those that get another order are written. */
export function moveSearchTemplate(id: Id, step: -1 | 1): void {
  const templates = listTemplates();
  const ids = moveBy(
    templates.map((template) => template.id),
    id,
    step,
  );
  const news = templates.flatMap(({ id: of, ...template }) => {
    const order = ids.indexOf(of) + 1;
    return order === template.order ? [] : [[searchTemplateSetting(of), { ...template, order }]];
  });
  change(Object.fromEntries(news) as Settings);
}

/** With null, it begins with everything again. */
export const beginSearchWith = (id: Id | null): void =>
  change({ [searchDefaultSetting(SPACE)]: id });
