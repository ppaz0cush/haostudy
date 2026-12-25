import type { Settings } from './settings.ts';

/** The part of Wrangler's configuration that decides who can reach the server, and which data it uses. */
export interface Configuration {
  name: string;
  vars?: Record<string, unknown>;
  d1_databases?: { binding: string; database_id?: string }[];
  workers_dev?: boolean;
  preview_urls?: boolean;
  routes?: unknown[];
}

/**
 * Completes the configuration that `npm run build` has written. The one in the repository has no number of a real
 * database, so nobody can reach the production data by accident, whatever they run.
 */
export function prepareConfiguration<T extends Configuration>(
  built: T,
  { databaseId, address }: Settings,
): T {
  if (built.vars?.ENVIRONMENT !== 'production') {
    throw new Error(
      'This build is for a local server, where whoever comes first chooses the password. Run "npm run build" again',
    );
  }
  if (built.d1_databases?.length !== 1) {
    throw new Error('The configuration has to name exactly one database');
  }
  return {
    ...built,
    d1_databases: built.d1_databases.map((database) => ({ ...database, database_id: databaseId })),
    // With a domain of its own, the app has no second address.
    workers_dev: address.hostname.endsWith('.workers.dev'),
    // Every version would get a public address of its own, with the same data.
    preview_urls: false,
  };
}
