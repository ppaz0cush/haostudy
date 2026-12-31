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

/** Where everybody opens the pages of Render: beside the app, under the name of a Worker of its own (`server/render/door`). */
export const renderAddress = ({ href }: URL): URL => new URL(href.replace(/\/\/[^.]+/, '//render'));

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
    vars: { ...built.vars, RENDER_ADDRESS: renderAddress(address).origin },
    d1_databases: built.d1_databases.map((database) => ({ ...database, database_id: databaseId })),
    workers_dev: true,
    // Every version would get a public address of its own, with the same data.
    preview_urls: false,
  };
}
