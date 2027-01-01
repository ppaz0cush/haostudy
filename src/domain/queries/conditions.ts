/**
 * The advanced filter of a table view: any number of conditions, joined by "and" or "or", with one level of groups. They apply in addition to the filters that have a button
 * of their own. The names are those of React Query Builder, so that a library could take over the editor without changing what is stored.
 */
export const COMBINATORS = ['and', 'or'] as const;
export type Combinator = (typeof COMBINATORS)[number];

/** Including those that are switched off. The database takes a limited number of values with one request. */
export const MOST_CONDITIONS = 30;

/** A hundred years: with many more, there would be no date to compare with. */
export const MOST_DAYS = 36_500;
