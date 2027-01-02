import type { ListedConcept, RenderPage } from '@/contract';
import { firstLine } from '@/domain';

/** A row of the list: a page of HTML, or a concept that he has shared. Nobody else can open anything of the second kind that is not here. */
export type Item = RenderPage | ListedConcept;

export const isConcept = (item: Item): item is ListedConcept => 'workspace' in item;
export const isPage = (item: Item): item is RenderPage => !isConcept(item);

export const isPublic = (item: Item): boolean => isConcept(item) || item.isPublic;
/** What stands in its address. */
export const linkOf = (item: Item): string => (isConcept(item) ? item.id : item.link);
export const titleOf = (item: Item): string =>
  isConcept(item) ? firstLine(item.title) || 'Untitled' : item.title;
/** Since when it is in the list. */
export const addedAt = (item: Item): string => (isConcept(item) ? item.since : item.createdAt);
export const sizeOf = (item: Item): number => (isConcept(item) ? 0 : item.size);
