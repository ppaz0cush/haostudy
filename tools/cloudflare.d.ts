import type * as cloudflare from '@cloudflare/workers-types';

/**
 * The tools use modules of the server, which expect these types to be there. Loading all types of Cloudflare's
 * runtime is not possible here, because they contradict those of the browser.
 */
declare global {
  type D1Database = cloudflare.D1Database;
  type D1PreparedStatement = cloudflare.D1PreparedStatement;
}
